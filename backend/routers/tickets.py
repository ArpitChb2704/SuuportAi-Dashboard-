from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc
from sqlalchemy.orm import selectinload
from pydantic import BaseModel
from typing import Optional
from datetime import datetime

from db.database import get_db
from models.ticket import Ticket, TicketStatus, TicketPriority, TicketCategory, TicketMode
from models.user import User
from models.message import Message
from core.security import get_current_user
from routers.activity import log_activity, get_sla_due

router = APIRouter(prefix="/tickets", tags=["tickets"])


class CreateTicketRequest(BaseModel):
    title: str
    description: str
    company_id: int
    priority: Optional[TicketPriority] = TicketPriority.medium
    category: Optional[TicketCategory] = TicketCategory.general


class UpdateTicketRequest(BaseModel):
    status: Optional[TicketStatus] = None
    priority: Optional[TicketPriority] = None
    category: Optional[TicketCategory] = None
    assigned_to_id: Optional[int] = None


class AddMessageRequest(BaseModel):
    content: str
    is_internal: bool = False


def ticket_to_dict(ticket: Ticket) -> dict:
    return {
        "id": ticket.id,
        "title": ticket.title,
        "description": ticket.description,
        "status": ticket.status,
        "priority": ticket.priority,
        "category": ticket.category,
        "mode": ticket.mode,
        "ai_active": ticket.ai_active,
        "transferred_at": ticket.transferred_at,
        "customer_id": ticket.customer_id,
        "company_id": ticket.company_id,
        "assigned_to_id": ticket.assigned_to_id,
        "ai_summary": ticket.ai_summary,
        "ai_suggested_reply": ticket.ai_suggested_reply,
        "created_at": ticket.created_at,
        "updated_at": ticket.updated_at,
        "customer": {
            "id": ticket.customer.id,
            "full_name": ticket.customer.full_name,
            "email": ticket.customer.email,
        } if ticket.customer else None,
        "assigned_to": {
            "id": ticket.assigned_to.id,
            "full_name": ticket.assigned_to.full_name,
        } if ticket.assigned_to else None,
        "message_count": len(ticket.messages) if ticket.messages else 0,
    }


async def run_ai_processing(ticket_id: int, title: str, description: str, company_id: int):
    from ai.graph import process_ticket
    from db.database import AsyncSessionLocal

    async with AsyncSessionLocal() as db:
        try:
            result = await process_ticket(ticket_id, title, description, company_id)
            ticket_result = await db.execute(select(Ticket).where(Ticket.id == ticket_id))
            ticket = ticket_result.scalar_one_or_none()
            if not ticket:
                return

            if result.get("priority"):
                try:
                    ticket.priority = TicketPriority(result["priority"])
                except ValueError:
                    pass
            if result.get("category"):
                try:
                    ticket.category = TicketCategory(result["category"])
                except ValueError:
                    pass
            if result.get("summary"):
                ticket.ai_summary = result["summary"]

            suggested = result.get("suggested_reply", "").strip()
            if suggested:
                ticket.ai_suggested_reply = suggested
                # Auto-post AI reply as a visible message in the thread
                ai_message = Message(
                    ticket_id=ticket_id,
                    sender_id=None,       # None = AI
                    content=suggested,
                    is_ai_generated=True,
                    is_internal=False,
                )
                db.add(ai_message)

            await db.commit()
        except Exception as e:
            print(f"[AI] processing error for ticket {ticket_id}: {e}")


# ── CRUD ──────────────────────────────────────────────────────────────────────

@router.post("/")
async def create_ticket(
    data: CreateTicketRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from routers.activity import get_sla_due
    ticket = Ticket(
        title=data.title,
        description=data.description,
        company_id=data.company_id,
        customer_id=current_user.id,
        priority=data.priority,
        category=data.category,
        mode=TicketMode.ai,
        ai_active=True,
        sla_due_at=get_sla_due(datetime.utcnow(), data.priority),
    )
    db.add(ticket)
    await db.flush()
    await db.refresh(ticket)

    message = Message(
        ticket_id=ticket.id,
        sender_id=current_user.id,
        content=data.description,
    )
    db.add(message)
    await log_activity(db, ticket.id, "ticket_created", {"title": data.title, "priority": str(data.priority)}, current_user.id)
    await db.commit()

    background_tasks.add_task(
        run_ai_processing,
        ticket.id, ticket.title, ticket.description, ticket.company_id,
    )
    return {"id": ticket.id, "title": ticket.title, "status": ticket.status, "created_at": ticket.created_at}


@router.get("/")
async def list_tickets(
    status: Optional[str] = None,
    priority: Optional[str] = None,
    company_id: Optional[int] = None,
    limit: int = 50,
    offset: int = 0,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = select(Ticket).options(
        selectinload(Ticket.customer),
        selectinload(Ticket.assigned_to),
        selectinload(Ticket.messages),
    )

    if current_user.role == "customer":
        query = query.where(Ticket.customer_id == current_user.id)
    elif current_user.company_id:
        target = company_id or current_user.company_id
        if target != current_user.company_id and current_user.role != "admin":
            raise HTTPException(status_code=403, detail="Access denied")
        query = query.where(Ticket.company_id == target)

    if status:
        query = query.where(Ticket.status == status)
    if priority:
        query = query.where(Ticket.priority == priority)

    query = query.order_by(desc(Ticket.created_at)).limit(limit).offset(offset)
    result = await db.execute(query)
    return [ticket_to_dict(t) for t in result.scalars().all()]


@router.get("/{ticket_id}")
async def get_ticket(
    ticket_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(Ticket)
        .options(
            selectinload(Ticket.customer),
            selectinload(Ticket.assigned_to),
            selectinload(Ticket.messages).selectinload(Message.sender),
        )
        .where(Ticket.id == ticket_id)
    )
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    if current_user.role == "customer" and ticket.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    if current_user.role in ("agent", "admin") and ticket.company_id != current_user.company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    data = ticket_to_dict(ticket)
    data["messages"] = [
        {
            "id": m.id,
            "content": m.content,
            "is_internal": m.is_internal,
            "is_ai_generated": m.is_ai_generated,
            "created_at": m.created_at,
            "sender": {
                "id": m.sender.id,
                "full_name": m.sender.full_name,
                "role": m.sender.role,
            } if m.sender else {"id": None, "full_name": "AI Assistant", "role": "ai"},
        }
        for m in ticket.messages
        if not m.is_internal or current_user.role in ("agent", "admin")
    ]
    return data


@router.patch("/{ticket_id}")
async def update_ticket(
    ticket_id: int,
    data: UpdateTicketRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in ("agent", "admin"):
        raise HTTPException(status_code=403, detail="Agent access required")

    result = await db.execute(select(Ticket).where(Ticket.id == ticket_id))
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if ticket.company_id != current_user.company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    if data.status is not None:
        old_status = ticket.status
        ticket.status = data.status
        if data.status == TicketStatus.resolved:
            ticket.resolved_at = datetime.utcnow()
        await log_activity(db, ticket.id, "status_changed",
            {"from": str(old_status), "to": str(data.status)}, current_user.id)
    if data.priority is not None:
        ticket.priority = data.priority
        await log_activity(db, ticket.id, "priority_changed", {"to": str(data.priority)}, current_user.id)
    if data.category is not None:
        ticket.category = data.category
    if data.assigned_to_id is not None:
        old_assignee = ticket.assigned_to_id
        ticket.assigned_to_id = data.assigned_to_id
        await log_activity(db, ticket.id, "assigned",
            {"to_agent_id": data.assigned_to_id}, current_user.id)

    await db.commit()
    return {"success": True}


@router.post("/{ticket_id}/messages")
async def add_message(
    ticket_id: int,
    data: AddMessageRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(Ticket).where(Ticket.id == ticket_id))
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    if current_user.role == "customer" and ticket.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    if current_user.role in ("agent", "admin") and ticket.company_id != current_user.company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    is_internal = data.is_internal and current_user.role in ("agent", "admin")

    message = Message(
        ticket_id=ticket_id,
        sender_id=current_user.id,
        content=data.content,
        is_internal=is_internal,
    )
    db.add(message)

    # Agent replies on open → move to in_progress
    if current_user.role in ("agent", "admin") and ticket.status == TicketStatus.open:
        ticket.status = TicketStatus.in_progress
        await log_activity(db, ticket_id, "status_changed", {"from": "open", "to": "in_progress"}, current_user.id)

    # Customer replies on resolved/closed → reopen ticket
    if current_user.role == "customer" and ticket.status in (TicketStatus.resolved, TicketStatus.closed):
        ticket.status = TicketStatus.open
        ticket.resolved_at = None
        await log_activity(db, ticket_id, "status_changed", {"from": str(ticket.status), "to": "open", "reason": "customer_replied"}, current_user.id)

    # Agent replies on resolved/closed → reopen to in_progress
    if current_user.role in ("agent", "admin") and ticket.status in (TicketStatus.resolved, TicketStatus.closed) and not is_internal:
        ticket.status = TicketStatus.in_progress
        ticket.resolved_at = None
        await log_activity(db, ticket_id, "status_changed", {"from": str(ticket.status), "to": "in_progress", "reason": "agent_replied"}, current_user.id)

    # Track first response time for SLA
    if current_user.role in ("agent", "admin") and not ticket.first_responded_at and not is_internal:
        ticket.first_responded_at = datetime.utcnow()

    await log_activity(db, ticket_id, "message_added",
        {"is_internal": is_internal, "sender_role": current_user.role}, current_user.id)
    await db.commit()
    await db.refresh(message)
    return {
        "id": message.id,
        "content": message.content,
        "is_internal": message.is_internal,
        "created_at": message.created_at,
    }


# ── AI Handoff ────────────────────────────────────────────────────────────────

@router.post("/{ticket_id}/transfer-to-human")
async def transfer_to_human(
    ticket_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Customer requests transfer from AI to human agent."""
    result = await db.execute(select(Ticket).where(Ticket.id == ticket_id))
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    # Only the ticket owner or an agent can transfer
    if current_user.role == "customer" and ticket.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied")

    if ticket.mode == TicketMode.human:
        return {"success": True, "message": "Already transferred to human"}

    ticket.mode = TicketMode.human
    ticket.ai_active = False
    ticket.transferred_at = datetime.utcnow()
    if ticket.status == TicketStatus.open:
        ticket.status = TicketStatus.open  # stays open, agent will pick up

    # Post system message — check it doesn't already exist
    from sqlalchemy import and_
    existing_msg = await db.execute(
        select(Message).where(
            and_(
                Message.ticket_id == ticket_id,
                Message.is_ai_generated == True,
                Message.content.contains("transferred to a human"),
            )
        )
    )
    if not existing_msg.scalar_one_or_none():
        system_msg = Message(
            ticket_id=ticket_id,
            sender_id=None,
            content="This conversation has been transferred to a human support agent. An agent will respond shortly.",
            is_ai_generated=True,
        )
        db.add(system_msg)

    await db.commit()
    return {"success": True, "mode": "human", "message": "Transferred to human agent"}


@router.post("/{ticket_id}/reactivate-ai")
async def reactivate_ai(
    ticket_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Agent can re-enable AI assistance (e.g. for AI suggested replies)."""
    if current_user.role not in ("agent", "admin"):
        raise HTTPException(status_code=403, detail="Agent access required")

    result = await db.execute(select(Ticket).where(Ticket.id == ticket_id))
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if ticket.company_id != current_user.company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    ticket.mode = TicketMode.ai
    ticket.ai_active = True
    ticket.transferred_at = None
    await db.commit()
    return {"success": True, "mode": "ai"}


@router.post("/{ticket_id}/retry-ai")
async def retry_ai(
    ticket_id: int,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Manually trigger AI processing for a ticket (customer or agent can call this)."""
    result = await db.execute(select(Ticket).where(Ticket.id == ticket_id))
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    if current_user.role == "customer" and ticket.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    if current_user.role in ("agent", "admin") and ticket.company_id != current_user.company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    background_tasks.add_task(
        run_ai_processing,
        ticket.id, ticket.title, ticket.description, ticket.company_id,
    )
    return {"success": True, "message": "AI processing started"}