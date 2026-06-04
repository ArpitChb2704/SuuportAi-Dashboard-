from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from pydantic import BaseModel
from typing import Optional
from datetime import datetime

from db.database import get_db
from models.ticket import Ticket
from models.message import Message
from models.user import User
from core.security import get_current_user

router = APIRouter(prefix="/smart-reply", tags=["smart-reply"])

REPLY_TYPES = ["professional", "troubleshooting", "escalation"]

REPLY_TYPE_META = {
    "professional": {
        "label": "Professional",
        "description": "Warm, empathetic reply addressing the issue",
        "icon": "MessageCircle",
        "color": "blue",
    },
    "troubleshooting": {
        "label": "Troubleshooting",
        "description": "Step-by-step guide to resolve the issue",
        "icon": "Wrench",
        "color": "amber",
    },
    "escalation": {
        "label": "Escalation",
        "description": "Escalate to specialist with timeline commitment",
        "icon": "AlertTriangle",
        "color": "red",
    },
}


class GenerateRequest(BaseModel):
    reply_type: str = "professional"   # professional | troubleshooting | escalation


@router.post("/{ticket_id}")
async def generate_smart_reply(
    ticket_id: int,
    data: GenerateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generate a smart reply of a given type for a ticket."""
    if current_user.role not in ("agent", "admin"):
        raise HTTPException(status_code=403, detail="Agent access required")

    if data.reply_type not in REPLY_TYPES:
        raise HTTPException(status_code=400, detail=f"reply_type must be one of {REPLY_TYPES}")

    result = await db.execute(
        select(Ticket)
        .options(selectinload(Ticket.messages).selectinload(Message.sender))
        .where(Ticket.id == ticket_id)
    )
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if ticket.company_id != current_user.company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    # Build conversation context from messages
    conversation = []
    for msg in ticket.messages:
        if msg.is_internal:
            continue  # skip internal notes
        if msg.sender:
            role_label = "Customer" if msg.sender.role == "customer" else f"Agent ({msg.sender.full_name})"
        else:
            role_label = "AI Assistant"
        conversation.append({"sender": role_label, "content": msg.content})

    from ai.rag import generate_smart_reply as ai_generate
    reply = ai_generate(
        title=ticket.title,
        description=ticket.description,
        company_id=ticket.company_id,
        reply_type=data.reply_type,
        conversation=conversation,
    )

    if not reply:
        raise HTTPException(status_code=500, detail="AI failed to generate a reply")

    # Save as the current AI suggested reply
    ticket.ai_suggested_reply = reply
    await db.commit()

    return {
        "reply": reply,
        "reply_type": data.reply_type,
        "meta": REPLY_TYPE_META[data.reply_type],
    }


@router.get("/types")
async def get_reply_types():
    """Return available reply types and their metadata."""
    return REPLY_TYPE_META