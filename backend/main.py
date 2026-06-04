from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from contextlib import asynccontextmanager
import os

from db.database import init_db
from routers import auth, companies, tickets, kb, ai_chat, invites, smart_reply, csat, activity, canned, attachments, customers
from core.config import get_settings

settings = get_settings()

UPLOAD_DIR = os.environ.get("UPLOAD_DIR", "./uploads")


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    print("✅ Database initialized")
    yield


app = FastAPI(title="SupportAI API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(companies.router)
app.include_router(tickets.router)
app.include_router(kb.router)
app.include_router(ai_chat.router)
app.include_router(invites.router)
app.include_router(smart_reply.router)
app.include_router(csat.router)
app.include_router(activity.router)
app.include_router(canned.router)
app.include_router(attachments.router)
app.include_router(customers.router)


@app.get("/")
async def root():
    return {"name": "SupportAI API", "version": "1.0.0", "status": "running"}

@app.get("/health")
async def health():
    return {"status": "ok"}