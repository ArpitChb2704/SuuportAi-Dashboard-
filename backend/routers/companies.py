from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from pydantic import BaseModel
from typing import Optional
import re

from db.database import get_db
from models.company import Company
from models.user import User, UserRole
from models.ticket import Ticket, TicketStatus
from core.security import get_current_user, hash_password

router = APIRouter(prefix="/companies", tags=["companies"])


class CreateCompanyRequest(BaseModel):
    name: str
    description: Optional[str] = None
    website: Optional[str] = None
    support_email: Optional[str] = None
    admin_email: str
    admin_password: str
    admin_name: str


class CompanyResponse(BaseModel):
    id: int
    name: str
    slug: str
    description: Optional[str]
    website: Optional[str]
    support_email: Optional[str]
    logo_url: Optional[str]

    class Config:
        from_attributes = True


def make_slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:50]


@router.post("/", response_model=dict)
async def create_company(data: CreateCompanyRequest, db: AsyncSession = Depends(get_db)):
    existing_user = await db.execute(select(User).where(User.email == data.admin_email))
    if existing_user.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Email already registered")

    base_slug = make_slug(data.name)
    slug, counter = base_slug, 1
    while True:
        existing = await db.execute(select(Company).where(Company.slug == slug))
        if not existing.scalar_one_or_none():
            break
        slug = f"{base_slug}-{counter}"
        counter += 1

    company = Company(
        name=data.name, slug=slug,
        description=data.description,
        website=data.website,
        support_email=data.support_email,
    )
    db.add(company)
    await db.flush()

    admin = User(
        email=data.admin_email,
        full_name=data.admin_name,
        password_hash=hash_password(data.admin_password),
        role=UserRole.admin,
        company_id=company.id,
    )
    db.add(admin)
    await db.flush()
    await db.commit()
    await db.refresh(admin)

    from core.security import create_access_token
    token = create_access_token({"sub": str(admin.id), "role": admin.role})

    return {
        "company": {"id": company.id, "name": company.name, "slug": company.slug},
        "user": {"id": admin.id, "email": admin.email, "role": admin.role, "company_id": company.id},
        "access_token": token,
        "token_type": "bearer",
    }


@router.get("/", response_model=list[CompanyResponse])
async def list_companies(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Company))
    return result.scalars().all()


@router.get("/{company_id}", response_model=CompanyResponse)
async def get_company(company_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Company).where(Company.id == company_id))
    company = result.scalar_one_or_none()
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")
    return company


@router.get("/{company_id}/stats")
async def get_company_stats(
    company_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.company_id != company_id and current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Access denied")

    stats = {}
    try:
        for status in TicketStatus:
            count_result = await db.execute(
                select(func.count(Ticket.id)).where(
                    Ticket.company_id == company_id,
                    Ticket.status == status,
                )
            )
            stats[status.value] = count_result.scalar() or 0
    except Exception as e:
        print(f"[Stats] error counting by status: {e}")
        stats = {s.value: 0 for s in TicketStatus}

    try:
        agent_count = await db.execute(
            select(func.count(User.id)).where(
                User.company_id == company_id,
                User.role.in_(["agent", "admin"]),
            )
        )
        stats["total_agents"] = agent_count.scalar() or 0
    except Exception:
        stats["total_agents"] = 0

    stats["total_tickets"] = sum(v for k, v in stats.items() if k != "total_agents")
    return stats


@router.get("/{company_id}/agents")
async def get_company_agents(
    company_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.company_id != company_id and current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Access denied")

    result = await db.execute(
        select(User).where(
            User.company_id == company_id,
            User.role.in_(["agent", "admin"]),
        )
    )
    agents = result.scalars().all()
    return [{"id": a.id, "full_name": a.full_name, "email": a.email, "role": a.role} for a in agents]


@router.delete("/{company_id}/agents/{agent_id}")
async def remove_agent(
    company_id: int,
    agent_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin can deactivate an agent (soft delete — keeps ticket history)."""
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Admins only")
    if current_user.company_id != company_id:
        raise HTTPException(status_code=403, detail="Access denied")
    if current_user.id == agent_id:
        raise HTTPException(status_code=400, detail="You cannot remove yourself")

    result = await db.execute(
        select(User).where(
            User.id == agent_id,
            User.company_id == company_id,
        )
    )
    agent = result.scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    agent.is_active = False
    await db.commit()
    return {"success": True, "message": f"{agent.full_name} has been removed"}