from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import Optional
from datetime import datetime, timedelta

from db.database import get_db
from models.ticket import Ticket, TicketPriority, TicketStatus
from models.activity_log import ActivityLog
from models.user import User
from core.security import get_current_user

router = APIRouter(prefix="/activity", tags=["activity"])

# SLA response time targets (hours) per priority
SLA_HOURS = {
    TicketPriority.urgent: 1,
    TicketPriority.high: 4,
    TicketPriority.medium: 8,
    TicketPriority.low: 24,
}


def get_sla_due(created_at: datetime, priority: TicketPriority) -> datetime:
    hours = SLA_HOURS.get(priority, 8)
    return created_at + timedelta(hours=hours)


async def log_activity(
    db: AsyncSession,
    ticket_id: int,
    action: str,
    detail: dict = None,
    user_id: int = None,
):
    """Helper — call from other routers to log ticket events."""
    entry = ActivityLog(
        ticket_id=ticket_id,
        user_id=user_id,
        action=action,
        detail=detail or {},
    )
    db.add(entry)
    # Don't commit here — caller handles the commit


@router.get("/ticket/{ticket_id}")
async def get_ticket_timeline(
    ticket_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return the full activity timeline for a ticket."""
    result = await db.execute(select(Ticket).where(Ticket.id == ticket_id))
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    if current_user.role == "customer" and ticket.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    if current_user.role in ("agent", "admin") and ticket.company_id != current_user.company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    logs_result = await db.execute(
        select(ActivityLog)
        .where(ActivityLog.ticket_id == ticket_id)
        .order_by(ActivityLog.created_at.asc())
    )
    logs = logs_result.scalars().all()

    # Include SLA info
    sla_due = get_sla_due(ticket.created_at, ticket.priority)
    now = datetime.utcnow()
    sla_status = "ok"
    if ticket.status not in (TicketStatus.resolved, TicketStatus.closed):
        if now > sla_due:
            sla_status = "breached"
        elif now > sla_due - timedelta(hours=1):
            sla_status = "at_risk"

    minutes_until_due = int((sla_due - now).total_seconds() / 60) if sla_due > now else 0

    return {
        "ticket_id": ticket_id,
        "sla": {
            "due_at": sla_due,
            "status": sla_status,
            "first_responded_at": ticket.first_responded_at,
            "minutes_until_due": max(0, minutes_until_due),
            "target_hours": SLA_HOURS.get(ticket.priority, 8),
        },
        "timeline": [
            {
                "id": log.id,
                "action": log.action,
                "detail": log.detail,
                "user_id": log.user_id,
                "created_at": log.created_at,
            }
            for log in logs
        ],
    }


@router.get("/company/{company_id}/sla")
async def get_company_sla(
    company_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return SLA overview — how many tickets are ok / at risk / breached."""
    if current_user.company_id != company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    result = await db.execute(
        select(Ticket).where(
            Ticket.company_id == company_id,
            Ticket.status.in_([TicketStatus.open, TicketStatus.in_progress, TicketStatus.waiting]),
        )
    )
    tickets = result.scalars().all()

    now = datetime.utcnow()
    sla_ok = []
    sla_at_risk = []
    sla_breached = []

    for t in tickets:
        due = get_sla_due(t.created_at, t.priority)
        if now > due:
            sla_breached.append({"id": t.id, "title": t.title, "priority": t.priority, "due_at": due})
        elif now > due - timedelta(hours=1):
            sla_at_risk.append({"id": t.id, "title": t.title, "priority": t.priority, "due_at": due})
        else:
            sla_ok.append(t.id)

    return {
        "ok": len(sla_ok),
        "at_risk": len(sla_at_risk),
        "breached": len(sla_breached),
        "at_risk_tickets": sla_at_risk,
        "breached_tickets": sla_breached,
    }