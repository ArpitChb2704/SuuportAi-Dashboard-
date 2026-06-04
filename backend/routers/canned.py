from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, or_
from pydantic import BaseModel
from typing import Optional

from db.database import get_db
from models.canned_response import CannedResponse
from models.user import User
from core.security import get_current_user, require_agent

router = APIRouter(prefix="/canned", tags=["canned-responses"])


class CreateCannedRequest(BaseModel):
    title: str
    shortcut: str      # e.g. "/greet"
    content: str
    category: Optional[str] = None


class UpdateCannedRequest(BaseModel):
    title: Optional[str] = None
    shortcut: Optional[str] = None
    content: Optional[str] = None
    category: Optional[str] = None


@router.get("/{company_id}")
async def list_canned(
    company_id: int,
    search: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_agent),
):
    if current_user.company_id != company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    query = select(CannedResponse).where(CannedResponse.company_id == company_id)

    if search:
        term = f"%{search.lower()}%"
        query = query.where(
            or_(
                CannedResponse.title.ilike(term),
                CannedResponse.shortcut.ilike(term),
                CannedResponse.content.ilike(term),
            )
        )

    query = query.order_by(CannedResponse.title)
    result = await db.execute(query)
    items = result.scalars().all()

    return [
        {
            "id": r.id,
            "title": r.title,
            "shortcut": r.shortcut,
            "content": r.content,
            "category": r.category,
            "created_at": r.created_at,
        }
        for r in items
    ]


@router.post("/{company_id}")
async def create_canned(
    company_id: int,
    data: CreateCannedRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_agent),
):
    if current_user.company_id != company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    # Ensure shortcut starts with /
    shortcut = data.shortcut if data.shortcut.startswith("/") else f"/{data.shortcut}"

    # Check uniqueness within company
    existing = await db.execute(
        select(CannedResponse).where(
            CannedResponse.company_id == company_id,
            CannedResponse.shortcut == shortcut,
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail=f"Shortcut {shortcut} already exists")

    item = CannedResponse(
        company_id=company_id,
        title=data.title,
        shortcut=shortcut,
        content=data.content,
        category=data.category,
        created_by_id=current_user.id,
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return {"id": item.id, "title": item.title, "shortcut": item.shortcut}


@router.put("/{company_id}/{item_id}")
async def update_canned(
    company_id: int,
    item_id: int,
    data: UpdateCannedRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_agent),
):
    if current_user.company_id != company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    result = await db.execute(
        select(CannedResponse).where(
            CannedResponse.id == item_id,
            CannedResponse.company_id == company_id,
        )
    )
    item = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Not found")

    if data.title is not None:
        item.title = data.title
    if data.shortcut is not None:
        item.shortcut = data.shortcut if data.shortcut.startswith("/") else f"/{data.shortcut}"
    if data.content is not None:
        item.content = data.content
    if data.category is not None:
        item.category = data.category

    await db.commit()
    return {"success": True}


@router.delete("/{company_id}/{item_id}")
async def delete_canned(
    company_id: int,
    item_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_agent),
):
    if current_user.company_id != company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    result = await db.execute(
        select(CannedResponse).where(
            CannedResponse.id == item_id,
            CannedResponse.company_id == company_id,
        )
    )
    item = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Not found")

    await db.delete(item)
    await db.commit()
    return {"success": True}