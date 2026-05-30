from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from pydantic import BaseModel
from typing import Optional

from db.database import get_db
from models.knowledge_base import KnowledgeBase
from models.user import User
from core.security import get_current_user, require_agent

router = APIRouter(prefix="/kb", tags=["knowledge-base"])


class CreateKBRequest(BaseModel):
    title: str
    content: str
    category: Optional[str] = None
    is_published: bool = True


class UpdateKBRequest(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    category: Optional[str] = None
    is_published: Optional[bool] = None


@router.get("/{company_id}")
async def list_articles(
    company_id: int,
    db: AsyncSession = Depends(get_db),
    # Must use Query() so FastAPI reads it as a query param, not path
    published_only: bool = Query(default=True),
):
    query = select(KnowledgeBase).where(KnowledgeBase.company_id == company_id)
    if published_only:
        query = query.where(KnowledgeBase.is_published == True)
    result = await db.execute(query)
    articles = result.scalars().all()
    return [
        {
            "id": a.id,
            "title": a.title,
            "content": a.content,
            "category": a.category,
            "is_published": a.is_published,
            "vector_id": a.vector_id,          # expose so frontend can show badge
            "created_at": a.created_at,
            "updated_at": a.updated_at,
        }
        for a in articles
    ]


@router.post("/{company_id}")
async def create_article(
    company_id: int,
    data: CreateKBRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_agent),
):
    if current_user.company_id != company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    article = KnowledgeBase(
        company_id=company_id,
        title=data.title,
        content=data.content,
        category=data.category or "",
        is_published=data.is_published,
        created_by_id=current_user.id,
    )
    db.add(article)
    await db.flush()   # gets article.id without committing

    vector_id = None
    if data.is_published:
        try:
            from db.vector_store import add_to_knowledge_base
            vector_id = f"kb_{article.id}"
            add_to_knowledge_base(
                company_id=company_id,
                doc_id=vector_id,
                content=f"{data.title}\n\n{data.content}",
                metadata={"article_id": article.id, "title": data.title, "category": data.category or ""},
            )
            article.vector_id = vector_id
        except Exception as e:
            print(f"[KB] create embed error: {e}")

    await db.commit()
    return {"id": article.id, "title": article.title, "vector_id": vector_id, "created_at": article.created_at}


@router.put("/{company_id}/{article_id}")
async def update_article(
    company_id: int,
    article_id: int,
    data: UpdateKBRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_agent),
):
    if current_user.company_id != company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    result = await db.execute(
        select(KnowledgeBase).where(
            KnowledgeBase.id == article_id,
            KnowledgeBase.company_id == company_id,
        )
    )
    article = result.scalar_one_or_none()
    if not article:
        raise HTTPException(status_code=404, detail="Article not found")

    if data.title is not None:
        article.title = data.title
    if data.content is not None:
        article.content = data.content
    if data.category is not None:
        article.category = data.category
    if data.is_published is not None:
        article.is_published = data.is_published

    # Re-embed
    try:
        from db.vector_store import add_to_knowledge_base, delete_from_knowledge_base
        if article.vector_id:
            delete_from_knowledge_base(company_id, article.vector_id)
        if article.is_published:
            vector_id = f"kb_{article.id}"
            add_to_knowledge_base(
                company_id=company_id,
                doc_id=vector_id,
                content=f"{article.title}\n\n{article.content}",
                metadata={"article_id": article.id, "title": article.title, "category": article.category or ""},
            )
            article.vector_id = vector_id
        else:
            article.vector_id = None
    except Exception as e:
        print(f"[KB] update embed error: {e}")

    await db.commit()
    return {"success": True}


@router.delete("/{company_id}/{article_id}")
async def delete_article(
    company_id: int,
    article_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_agent),
):
    if current_user.company_id != company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    result = await db.execute(
        select(KnowledgeBase).where(
            KnowledgeBase.id == article_id,
            KnowledgeBase.company_id == company_id,
        )
    )
    article = result.scalar_one_or_none()
    if not article:
        raise HTTPException(status_code=404, detail="Article not found")

    if article.vector_id:
        try:
            from db.vector_store import delete_from_knowledge_base
            delete_from_knowledge_base(company_id, article.vector_id)
        except Exception:
            pass

    await db.delete(article)
    await db.commit()
    return {"success": True}


@router.post("/{company_id}/resync")
async def resync_kb(
    company_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_agent),
):
    if current_user.company_id != company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    result = await db.execute(
        select(KnowledgeBase).where(
            KnowledgeBase.company_id == company_id,
            KnowledgeBase.is_published == True,
        )
    )
    articles = result.scalars().all()

    from db.vector_store import add_to_knowledge_base, collection_count
    synced = 0
    errors = 0

    for article in articles:
        try:
            vector_id = f"kb_{article.id}"
            add_to_knowledge_base(
                company_id=company_id,
                doc_id=vector_id,
                content=f"{article.title}\n\n{article.content}",
                metadata={
                    "article_id": article.id,
                    "title": article.title,
                    "category": article.category or "",
                },
            )
            # Use UPDATE statement directly — avoids SQLAlchemy object tracking issues
            await db.execute(
                update(KnowledgeBase)
                .where(KnowledgeBase.id == article.id)
                .values(vector_id=vector_id)
            )
            synced += 1
        except Exception as e:
            print(f"[KB Resync] error on article {article.id}: {e}")
            errors += 1

    await db.commit()
    count = collection_count(company_id)
    return {
        "synced": synced,
        "errors": errors,
        "total_in_vector_store": count,
        "message": f"Re-synced {synced} articles. Vector store now has {count} documents.",
    }


@router.get("/{company_id}/debug")
async def debug_kb(
    company_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_agent),
):
    if current_user.company_id != company_id:
        raise HTTPException(status_code=403, detail="Access denied")

    db_result = await db.execute(
        select(KnowledgeBase).where(KnowledgeBase.company_id == company_id)
    )
    db_articles = db_result.scalars().all()

    from db.vector_store import collection_count, list_collection_ids
    vs_count = collection_count(company_id)
    vs_ids = list_collection_ids(company_id)

    return {
        "db_total": len(db_articles),
        "db_published": sum(1 for a in db_articles if a.is_published),
        "vector_store_count": vs_count,
        "vector_store_ids": vs_ids,
        "articles": [
            {"id": a.id, "title": a.title, "vector_id": a.vector_id, "published": a.is_published}
            for a in db_articles
        ],
    }