import secrets
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel, EmailStr
from typing import Optional

from db.database import get_db
from models.invite import Invite, InviteRole
from models.user import User, UserRole
from models.company import Company
from core.security import get_current_user, hash_password, create_access_token

router = APIRouter(prefix="/invites", tags=["invites"])


class CreateInviteRequest(BaseModel):
    email: Optional[EmailStr] = None     # optional: lock invite to specific email
    role: InviteRole = InviteRole.agent
    expires_hours: int = 48


class RegisterViaInviteRequest(BaseModel):
    token: str
    full_name: str
    email: EmailStr
    password: str


# ── Admin: create invite ──────────────────────────────────────────────────────

@router.post("/")
async def create_invite(
    data: CreateInviteRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in ("admin",):
        raise HTTPException(status_code=403, detail="Only admins can create invites")

    token = secrets.token_urlsafe(32)
    invite = Invite(
        token=token,
        company_id=current_user.company_id,
        email=data.email,
        role=data.role,
        created_by_id=current_user.id,
        expires_at=datetime.utcnow() + timedelta(hours=data.expires_hours),
    )
    db.add(invite)
    await db.commit()
    await db.refresh(invite)

    return {
        "id": invite.id,
        "token": token,
        "invite_url": f"/invite/{token}",   # frontend will use this
        "email": data.email,
        "role": data.role,
        "expires_at": invite.expires_at,
    }


@router.get("/")
async def list_invites(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Admins only")

    result = await db.execute(
        select(Invite)
        .where(Invite.company_id == current_user.company_id)
        .order_by(Invite.created_at.desc())
    )
    invites = result.scalars().all()
    now = datetime.utcnow()
    return [
        {
            "id": i.id,
            "token": i.token,
            "invite_url": f"/invite/{i.token}",
            "email": i.email,
            "role": i.role,
            "used": i.used,
            "expired": i.expires_at < now,
            "expires_at": i.expires_at,
            "created_at": i.created_at,
        }
        for i in invites
    ]


@router.delete("/{invite_id}")
async def revoke_invite(
    invite_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Admins only")

    result = await db.execute(
        select(Invite).where(
            Invite.id == invite_id,
            Invite.company_id == current_user.company_id,
        )
    )
    invite = result.scalar_one_or_none()
    if not invite:
        raise HTTPException(status_code=404, detail="Invite not found")

    await db.delete(invite)
    await db.commit()
    return {"success": True}


# ── Public: validate token (no auth required) ─────────────────────────────────

@router.get("/validate/{token}")
async def validate_invite(token: str, db: AsyncSession = Depends(get_db)):
    """Called by the register page to show company name and pre-fill email."""
    result = await db.execute(select(Invite).where(Invite.token == token))
    invite = result.scalar_one_or_none()

    if not invite:
        raise HTTPException(status_code=404, detail="Invite not found or invalid")
    if invite.used:
        raise HTTPException(status_code=400, detail="This invite has already been used")
    if invite.expires_at < datetime.utcnow():
        raise HTTPException(status_code=400, detail="This invite has expired")

    # Return company info so the register form can show it
    company_result = await db.execute(
        select(Company).where(Company.id == invite.company_id)
    )
    company = company_result.scalar_one_or_none()

    return {
        "valid": True,
        "email": invite.email,              # pre-fill if set
        "role": invite.role,
        "company": {
            "id": company.id,
            "name": company.name,
        } if company else None,
    }


# ── Public: register via invite ───────────────────────────────────────────────

@router.post("/register")
async def register_via_invite(
    data: RegisterViaInviteRequest,
    db: AsyncSession = Depends(get_db),
):
    # Validate token
    result = await db.execute(select(Invite).where(Invite.token == data.token))
    invite = result.scalar_one_or_none()

    if not invite:
        raise HTTPException(status_code=404, detail="Invalid invite token")
    if invite.used:
        raise HTTPException(status_code=400, detail="Invite already used")
    if invite.expires_at < datetime.utcnow():
        raise HTTPException(status_code=400, detail="Invite expired")

    # If invite was locked to a specific email, enforce it
    if invite.email and invite.email.lower() != data.email.lower():
        raise HTTPException(
            status_code=400,
            detail=f"This invite was sent to {invite.email}"
        )

    # Check email not already taken
    existing = await db.execute(select(User).where(User.email == data.email))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Email already registered")

    # Create user
    role = UserRole.admin if invite.role == InviteRole.admin else UserRole.agent
    user = User(
        email=data.email,
        full_name=data.full_name,
        password_hash=hash_password(data.password),
        role=role,
        company_id=invite.company_id,
    )
    db.add(user)

    # Mark invite as used
    invite.used = True

    await db.flush()
    await db.refresh(user)
    await db.commit()

    token = create_access_token({"sub": str(user.id), "role": user.role})
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "company_id": user.company_id,
        },
    }