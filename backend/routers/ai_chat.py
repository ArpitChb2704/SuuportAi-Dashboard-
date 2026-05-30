import re
import json
from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel
from typing import Optional

from db.database import get_db, AsyncSessionLocal
from models.company import Company
from models.ticket import Ticket, TicketStatus, TicketPriority, TicketCategory, TicketMode
from models.message import Message
from models.user import User
from core.security import get_current_user

router = APIRouter(prefix="/ai", tags=["ai"])


# ── Pydantic schemas ──────────────────────────────────────────────────────────

class ChatRequest(BaseModel):
    company_id: int
    message: str
    history: Optional[list] = []


class AddMessageRequest(BaseModel):
    ticket_id: int
    content: str


class CreateTicketRequest(BaseModel):
    company_id: int
    title: str
    description: str
    priority: Optional[str] = "medium"
    category: Optional[str] = "general"


# ── Helpers ───────────────────────────────────────────────────────────────────

async def _get_customer_tickets(db: AsyncSession, customer_id: int, company_id: int) -> list:
    result = await db.execute(
        select(Ticket)
        .where(Ticket.customer_id == customer_id, Ticket.company_id == company_id)
        .order_by(Ticket.created_at.desc())
        .limit(10)
    )
    tickets = result.scalars().all()
    return [
        {
            "id": t.id,
            "title": t.title,
            "status": t.status.value if hasattr(t.status, "value") else str(t.status),
            "priority": t.priority.value if hasattr(t.priority, "value") else str(t.priority),
            "category": t.category.value if hasattr(t.category, "value") else str(t.category),
            "created_at": t.created_at.strftime("%Y-%m-%d") if t.created_at else "",
        }
        for t in tickets
    ]


def _parse_action(reply_text: str) -> tuple[str, dict | None]:
    """Extract <action>...</action> JSON block from AI reply if present."""
    pattern = r"<action>\s*(\{.*?\})\s*</action>"
    match = re.search(pattern, reply_text, re.DOTALL)
    if not match:
        return reply_text, None
    try:
        action = json.loads(match.group(1))
        # Remove the action block from the visible reply
        clean = re.sub(pattern, "", reply_text, flags=re.DOTALL).strip()
        return clean, action
    except Exception:
        return reply_text, None


async def _execute_action(
    action: dict,
    db: AsyncSession,
    user: User,
    company_id: int,
) -> dict:
    """Execute a ticket action requested by the AI on behalf of the customer."""
    action_type = action.get("type")

    if action_type == "add_message":
        ticket_id = action.get("ticket_id")
        content = action.get("message", "").strip()
        if not ticket_id or not content:
            return {"success": False, "error": "Missing ticket_id or message"}

        result = await db.execute(
            select(Ticket).where(
                Ticket.id == ticket_id,
                Ticket.customer_id == user.id,
                Ticket.company_id == company_id,
            )
        )
        ticket = result.scalar_one_or_none()
        if not ticket:
            return {"success": False, "error": f"Ticket #{ticket_id} not found or access denied"}

        msg = Message(ticket_id=ticket_id, sender_id=user.id, content=content)
        db.add(msg)
        await db.commit()
        return {"success": True, "type": "add_message", "ticket_id": ticket_id}

    elif action_type == "create_ticket":
        title = action.get("title", "").strip()
        description = action.get("description", "").strip()
        if not title or not description:
            return {"success": False, "error": "Missing title or description"}

        try:
            priority = TicketPriority(action.get("priority", "medium"))
        except ValueError:
            priority = TicketPriority.medium
        try:
            category = TicketCategory(action.get("category", "general"))
        except ValueError:
            category = TicketCategory.general

        ticket = Ticket(
            title=title,
            description=description,
            company_id=company_id,
            customer_id=user.id,
            priority=priority,
            category=category,
            mode=TicketMode.ai,
            ai_active=True,
        )
        db.add(ticket)
        await db.flush()

        msg = Message(ticket_id=ticket.id, sender_id=user.id, content=description)
        db.add(msg)
        await db.commit()
        await db.refresh(ticket)
        return {"success": True, "type": "create_ticket", "ticket_id": ticket.id, "title": title}

    return {"success": False, "error": f"Unknown action type: {action_type}"}


# ── REST endpoints ────────────────────────────────────────────────────────────

@router.post("/chat")
async def chat_anonymous(data: ChatRequest, db: AsyncSession = Depends(get_db)):
    """Public chat — KB context only, no ticket operations."""
    from ai.rag import chat_with_ai

    result = await db.execute(select(Company).where(Company.id == data.company_id))
    company = result.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")

    reply = chat_with_ai(
        company_id=data.company_id,
        company_name=company.name,
        user_message=data.message,
        chat_history=data.history or [],
        customer_tickets=None,
    )
    clean_reply, _ = _parse_action(reply)  # strip any action blocks for anonymous
    return {"reply": clean_reply}


@router.post("/chat/authenticated")
async def chat_authenticated(
    data: ChatRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Authenticated chat — ticket context + AI can create/update tickets."""
    from ai.rag import chat_with_ai

    result = await db.execute(select(Company).where(Company.id == data.company_id))
    company = result.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")

    customer_tickets = await _get_customer_tickets(db, current_user.id, data.company_id)

    reply = chat_with_ai(
        company_id=data.company_id,
        company_name=company.name,
        user_message=data.message,
        chat_history=data.history or [],
        customer_tickets=customer_tickets,
    )

    clean_reply, action = _parse_action(reply)
    action_result = None
    if action:
        action_result = await _execute_action(action, db, current_user, data.company_id)

    return {
        "reply": clean_reply,
        "action": action_result,
        "ticket_count": len(customer_tickets),
    }


@router.post("/ticket-action")
async def manual_ticket_action(
    data: dict,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Direct ticket action endpoint (used by frontend confirmation buttons)."""
    company_id = data.get("company_id")
    if not company_id:
        raise HTTPException(status_code=400, detail="company_id required")
    result = await _execute_action(data, db, current_user, company_id)
    return result


@router.post("/regenerate-reply/{ticket_id}")
async def regenerate_reply(
    ticket_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from ai.rag import generate_ai_reply

    if current_user.role not in ("agent", "admin"):
        raise HTTPException(status_code=403, detail="Agent access required")

    result = await db.execute(select(Ticket).where(Ticket.id == ticket_id))
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if ticket.company_id != current_user.company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    reply = generate_ai_reply(ticket.title, ticket.description, ticket.company_id)
    ticket.ai_suggested_reply = reply
    await db.commit()
    return {"suggested_reply": reply}


@router.get("/search-kb/{company_id}")
async def search_kb(company_id: int, q: str, db: AsyncSession = Depends(get_db)):
    from db.vector_store import search_knowledge_base
    results = search_knowledge_base(company_id, q, n_results=5)
    return {"results": results, "query": q, "count": len(results)}


# ── WebSocket ─────────────────────────────────────────────────────────────────

class ConnectionManager:
    def __init__(self):
        self.active: dict[str, WebSocket] = {}

    async def connect(self, ws_id: str, ws: WebSocket):
        await ws.accept()
        self.active[ws_id] = ws

    def disconnect(self, ws_id: str):
        self.active.pop(ws_id, None)


manager = ConnectionManager()


@router.websocket("/ws/chat/{company_id}")
async def websocket_chat(websocket: WebSocket, company_id: int, token: Optional[str] = None):
    """WebSocket chat with full ticket context + action execution."""
    from ai.rag import chat_with_ai

    ws_id = f"chat_{company_id}_{id(websocket)}"
    await manager.connect(ws_id, websocket)

    async with AsyncSessionLocal() as db:
        res = await db.execute(select(Company).where(Company.id == company_id))
        company = res.scalar_one_or_none()
        company_name = company.name if company else "Support"

        current_user = None
        customer_tickets = None
        if token:
            try:
                from core.security import decode_token
                payload = decode_token(token)
                user_id = payload.get("sub")
                if user_id:
                    u_res = await db.execute(select(User).where(User.id == int(user_id)))
                    current_user = u_res.scalar_one_or_none()
                    if current_user:
                        customer_tickets = await _get_customer_tickets(db, current_user.id, company_id)
            except Exception:
                pass

    history = []
    try:
        await websocket.send_json({
            "type": "connected",
            "company_name": company_name,
            "has_ticket_context": customer_tickets is not None,
            "ticket_count": len(customer_tickets) if customer_tickets else 0,
        })

        while True:
            raw = await websocket.receive_text()
            data = json.loads(raw)
            user_message = data.get("message", "")
            if not user_message:
                continue

            await websocket.send_json({"type": "typing"})

            reply = chat_with_ai(
                company_id=company_id,
                company_name=company_name,
                user_message=user_message,
                chat_history=history,
                customer_tickets=customer_tickets,
            )

            clean_reply, action = _parse_action(reply)

            # Execute action if user is authenticated
            action_result = None
            if action and current_user:
                async with AsyncSessionLocal() as db:
                    action_result = await _execute_action(action, db, current_user, company_id)
                # Refresh ticket list after mutations
                if action_result and action_result.get("success"):
                    async with AsyncSessionLocal() as db:
                        customer_tickets = await _get_customer_tickets(db, current_user.id, company_id)

            history.append({"role": "user", "content": user_message})
            history.append({"role": "assistant", "content": clean_reply})

            await websocket.send_json({
                "type": "message",
                "content": clean_reply,
                "action": action_result,
            })

    except WebSocketDisconnect:
        manager.disconnect(ws_id)
    except Exception as e:
        try:
            await websocket.send_json({"type": "error", "message": str(e)})
        except Exception:
            pass
        manager.disconnect(ws_id)