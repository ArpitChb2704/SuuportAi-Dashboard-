import os
import uuid
import aiofiles
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from db.database import get_db
from models.attachment import Attachment
from models.ticket import Ticket
from models.user import User
from core.security import get_current_user

router = APIRouter(prefix="/attachments", tags=["attachments"])

UPLOAD_DIR = os.environ.get("UPLOAD_DIR", "./uploads")
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB
ALLOWED_TYPES = {
    "image/jpeg", "image/png", "image/gif", "image/webp",
    "application/pdf",
    "text/plain",
    "application/zip",
}


def ensure_upload_dir():
    os.makedirs(UPLOAD_DIR, exist_ok=True)


@router.post("/upload/{ticket_id}")
async def upload_attachment(
    ticket_id: int,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ensure_upload_dir()

    # Verify ticket access
    result = await db.execute(select(Ticket).where(Ticket.id == ticket_id))
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    if current_user.role == "customer" and ticket.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied")
    if current_user.role in ("agent", "admin") and ticket.company_id != current_user.company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    # Validate file type
    content_type = file.content_type or "application/octet-stream"
    if content_type not in ALLOWED_TYPES:
        raise HTTPException(status_code=400, detail=f"File type {content_type} not allowed")

    # Read and validate size
    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(status_code=400, detail="File too large (max 10MB)")

    # Store with UUID filename
    ext = os.path.splitext(file.filename or "file")[1]
    stored_name = f"{uuid.uuid4().hex}{ext}"
    file_path = os.path.join(UPLOAD_DIR, stored_name)

    async with aiofiles.open(file_path, "wb") as f:
        await f.write(contents)

    attachment = Attachment(
        ticket_id=ticket_id,
        uploaded_by_id=current_user.id,
        filename=file.filename or stored_name,
        stored_filename=stored_name,
        content_type=content_type,
        file_size=len(contents),
    )
    db.add(attachment)
    await db.commit()
    await db.refresh(attachment)

    return {
        "id": attachment.id,
        "filename": attachment.filename,
        "content_type": attachment.content_type,
        "file_size": attachment.file_size,
        "url": f"/attachments/file/{attachment.id}",
    }


@router.get("/ticket/{ticket_id}")
async def list_attachments(
    ticket_id: int,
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

    att_result = await db.execute(
        select(Attachment).where(Attachment.ticket_id == ticket_id)
        .order_by(Attachment.created_at.desc())
    )
    attachments = att_result.scalars().all()

    return [
        {
            "id": a.id,
            "filename": a.filename,
            "content_type": a.content_type,
            "file_size": a.file_size,
            "url": f"/attachments/file/{a.id}",
            "created_at": a.created_at,
            "uploaded_by_id": a.uploaded_by_id,
        }
        for a in attachments
    ]


@router.get("/file/{attachment_id}")
async def serve_file(
    attachment_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(Attachment).where(Attachment.id == attachment_id))
    att = result.scalar_one_or_none()
    if not att:
        raise HTTPException(status_code=404, detail="Attachment not found")

    file_path = os.path.join(UPLOAD_DIR, att.stored_filename)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="File not found on disk")

    return FileResponse(
        file_path,
        media_type=att.content_type,
        filename=att.filename,
    )


@router.delete("/{attachment_id}")
async def delete_attachment(
    attachment_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(Attachment).where(Attachment.id == attachment_id))
    att = result.scalar_one_or_none()
    if not att:
        raise HTTPException(status_code=404, detail="Not found")

    # Only uploader or agent can delete
    if att.uploaded_by_id != current_user.id and current_user.role not in ("agent", "admin"):
        raise HTTPException(status_code=403, detail="Access denied")

    # Delete file from disk
    file_path = os.path.join(UPLOAD_DIR, att.stored_filename)
    if os.path.exists(file_path):
        os.remove(file_path)

    await db.delete(att)
    await db.commit()
    return {"success": True}