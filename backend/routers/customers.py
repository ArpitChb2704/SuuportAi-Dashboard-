from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, desc
from datetime import datetime

from db.database import get_db
from models.ticket import Ticket, TicketStatus
from models.csat import CSATRating
from models.user import User
from core.security import get_current_user

router = APIRouter(prefix="/customers", tags=["customers"])


@router.get("/{customer_id}/history")
async def get_customer_history(
    customer_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Full history for a customer — used in the ticket sidebar."""
    # Agents can see any customer; customers can only see themselves
    if current_user.role == "customer" and current_user.id != customer_id:
        raise HTTPException(status_code=403, detail="Access denied")

    # Get customer info
    cust_result = await db.execute(select(User).where(User.id == customer_id))
    customer = cust_result.scalar_one_or_none()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    # All tickets for this customer (filter by company for agents)
    query = select(Ticket).where(Ticket.customer_id == customer_id)
    if current_user.role in ("agent", "admin") and current_user.company_id:
        query = query.where(Ticket.company_id == current_user.company_id)

    query = query.order_by(desc(Ticket.created_at))
    tickets_result = await db.execute(query)
    tickets = tickets_result.scalars().all()

    # CSAT ratings
    csat_result = await db.execute(
        select(CSATRating).where(CSATRating.customer_id == customer_id)
    )
    ratings = csat_result.scalars().all()
    avg_csat = round(sum(r.rating for r in ratings) / len(ratings), 1) if ratings else None

    # Stats
    total = len(tickets)
    resolved = sum(1 for t in tickets if t.status in (TicketStatus.resolved, TicketStatus.closed))
    open_count = sum(1 for t in tickets if t.status == TicketStatus.open)

    # First ticket date
    first_ticket = tickets[-1].created_at if tickets else None

    # Recent tickets (last 5)
    recent = [
        {
            "id": t.id,
            "title": t.title,
            "status": t.status,
            "priority": t.priority,
            "created_at": t.created_at,
        }
        for t in tickets[:5]
    ]

    return {
        "customer": {
            "id": customer.id,
            "full_name": customer.full_name,
            "email": customer.email,
            "created_at": customer.created_at,
        },
        "stats": {
            "total_tickets": total,
            "open_tickets": open_count,
            "resolved_tickets": resolved,
            "avg_csat": avg_csat,
            "first_ticket_at": first_ticket,
            "member_since": customer.created_at,
        },
        "recent_tickets": recent,
    }