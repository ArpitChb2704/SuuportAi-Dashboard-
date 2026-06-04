from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from pydantic import BaseModel
from typing import Optional
from datetime import datetime

from db.database import get_db
from models.csat import CSATRating
from models.ticket import Ticket, TicketStatus
from models.user import User
from core.security import get_current_user

router = APIRouter(prefix="/csat", tags=["csat"])


class SubmitRatingRequest(BaseModel):
    rating: int        # 1-5
    comment: Optional[str] = None


@router.post("/{ticket_id}")
async def submit_rating(
    ticket_id: int,
    data: SubmitRatingRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Customer submits a satisfaction rating for a resolved ticket."""
    if not 1 <= data.rating <= 5:
        raise HTTPException(status_code=400, detail="Rating must be between 1 and 5")

    # Only the ticket owner can rate
    result = await db.execute(select(Ticket).where(Ticket.id == ticket_id))
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if ticket.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the ticket owner can rate")
    if ticket.status not in (TicketStatus.resolved, TicketStatus.closed):
        raise HTTPException(status_code=400, detail="Can only rate resolved or closed tickets")

    # Check not already rated
    existing = await db.execute(
        select(CSATRating).where(CSATRating.ticket_id == ticket_id)
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="You have already rated this ticket")

    rating = CSATRating(
        ticket_id=ticket_id,
        customer_id=current_user.id,
        agent_id=ticket.assigned_to_id,
        rating=data.rating,
        comment=data.comment,
    )
    db.add(rating)
    await db.commit()

    return {"success": True, "rating": data.rating}


@router.get("/{ticket_id}")
async def get_ticket_rating(
    ticket_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(CSATRating).where(CSATRating.ticket_id == ticket_id)
    )
    rating = result.scalar_one_or_none()
    if not rating:
        return {"rated": False}
    return {
        "rated": True,
        "rating": rating.rating,
        "comment": rating.comment,
        "created_at": rating.created_at,
    }


@router.get("/company/{company_id}/stats")
async def get_csat_stats(
    company_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Agent/admin sees company CSAT summary."""
    if current_user.company_id != company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    result = await db.execute(
        select(CSATRating)
        .join(Ticket, CSATRating.ticket_id == Ticket.id)
        .where(Ticket.company_id == company_id)
    )
    ratings = result.scalars().all()

    if not ratings:
        return {"total": 0, "average": None, "breakdown": {1: 0, 2: 0, 3: 0, 4: 0, 5: 0}}

    breakdown = {1: 0, 2: 0, 3: 0, 4: 0, 5: 0}
    for r in ratings:
        breakdown[r.rating] = breakdown.get(r.rating, 0) + 1

    avg = sum(r.rating for r in ratings) / len(ratings)

    return {
        "total": len(ratings),
        "average": round(avg, 2),
        "breakdown": breakdown,
    }


@router.get("/agent/{agent_id}/stats")
async def get_agent_csat(
    agent_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Agent sees their own CSAT score."""
    if current_user.id != agent_id and current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Access denied")

    result = await db.execute(
        select(CSATRating).where(CSATRating.agent_id == agent_id)
    )
    ratings = result.scalars().all()

    if not ratings:
        return {"total": 0, "average": None}

    avg = sum(r.rating for r in ratings) / len(ratings)
    return {
        "total": len(ratings),
        "average": round(avg, 2),
        "breakdown": {i: sum(1 for r in ratings if r.rating == i) for i in range(1, 6)},
        "recent": [
            {"rating": r.rating, "comment": r.comment, "created_at": r.created_at}
            for r in sorted(ratings, key=lambda x: x.created_at, reverse=True)[:5]
        ],
    }