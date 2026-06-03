# SupportAI

An AI-powered customer support ticketing system built with FastAPI, React, Groq LLM, LangChain RAG, and LangGraph workflows. Inspired by Zammad.

![Stack](https://img.shields.io/badge/FastAPI-0.111-green) ![React](https://img.shields.io/badge/React-18-blue) ![Groq](https://img.shields.io/badge/LLM-Groq%20llama3-orange) ![License](https://img.shields.io/badge/license-MIT-lightgrey)

---

## What it does

SupportAI lets companies set up an AI-powered helpdesk in minutes. Customers submit tickets or chat with an AI bot that answers from the company's knowledge base. When the AI can't help, the customer transfers to a human agent with one click. Agents see AI-suggested replies, manage tickets, and invite teammates via secure links.

---

## Features

### Customer
- Register and submit support tickets
- AI auto-responds instantly using the company knowledge base (RAG)
- Live chat with AI support bot — asks about ticket status, creates new tickets, adds replies
- Transfer from AI to human agent at any time
- Track all tickets and their status
- View and edit account profile, change password

### Agent / Admin
- Dashboard with ticket stats (open, in-progress, waiting, resolved)
- Full ticket management — assign, update status, priority, category
- AI-suggested reply shown before sending (one click to use, or regenerate)
- Internal notes (hidden from customers)
- Knowledge base editor — articles auto-embedded into vector store for RAG
- Invite agents via secure link (48h expiry, optional email lock)
- Remove agents from team (soft delete, preserves ticket history)
- View and edit own profile, change password

### AI Pipeline (LangGraph)
```
New ticket submitted
      ↓
[Classify] — Groq LLM assigns priority, category, summary
      ↓
[Search KB] — ChromaDB finds relevant knowledge base articles
      ↓
[Generate reply] — Groq LLM + RAG drafts reply
      ↓
Reply posted as message + saved as AI suggestion for agent
```

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite + Tailwind CSS |
| Backend | FastAPI + SQLAlchemy (async) |
| Database | PostgreSQL |
| Cache | Redis |
| Vector store | ChromaDB (PersistentClient) |
| Embeddings | fastembed — BAAI/bge-small-en-v1.5 (CPU, ~50MB) |
| LLM | Groq API — llama3-70b-8192 |
| AI orchestration | LangGraph + LangChain |
| Auth | JWT (python-jose + passlib/bcrypt) |

---

## Project structure

```
supportai/
├── docker-compose.yml
├── .env.example
├── README.md
│
├── backend/
│   ├── main.py                    # FastAPI app, lifespan, CORS
│   ├── requirements.txt
│   ├── Dockerfile
│   │
│   ├── core/
│   │   ├── config.py              # Settings via pydantic-settings + .env
│   │   └── security.py            # JWT, password hashing, auth dependencies
│   │
│   ├── db/
│   │   ├── database.py            # Async SQLAlchemy engine + session
│   │   └── vector_store.py        # ChromaDB client, embed, search, upsert
│   │
│   ├── models/
│   │   ├── user.py                # User (customer / agent / admin)
│   │   ├── company.py             # Company
│   │   ├── ticket.py              # Ticket (with mode: ai/human, ai_active)
│   │   ├── message.py             # Message (supports internal notes + AI messages)
│   │   ├── knowledge_base.py      # KB articles with vector_id
│   │   └── invite.py              # Agent invite tokens
│   │
│   ├── routers/
│   │   ├── auth.py                # Register, login, /me, update profile, change password
│   │   ├── companies.py           # Company CRUD, stats, agent management
│   │   ├── tickets.py             # Ticket CRUD, messages, AI handoff, retry AI
│   │   ├── kb.py                  # Knowledge base CRUD, embed, resync, debug
│   │   ├── ai_chat.py             # AI chat (HTTP + WebSocket), ticket actions
│   │   └── invites.py             # Create invite, validate token, register via invite
│   │
│   └── ai/
│       ├── prompts.py             # All LLM prompt templates
│       ├── rag.py                 # classify_ticket, generate_ai_reply, chat_with_ai
│       └── graph.py               # LangGraph workflow: classify → search KB → reply
│
└── frontend/
    ├── Dockerfile
    ├── package.json
    ├── vite.config.js
    ├── tailwind.config.js
    │
    └── src/
        ├── main.jsx
        ├── App.jsx                # Router with role-based protected routes
        ├── index.css              # Tailwind + custom component classes
        │
        ├── api/
        │   └── client.js          # Axios instance + all API helpers
        │
        ├── store/
        │   └── auth.js            # Zustand auth store (persisted to localStorage)
        │
        ├── lib/
        │   └── utils.js           # Helpers, badge color maps, date formatters
        │
        ├── components/
        │   ├── Layout.jsx         # Sidebar navigation with role-aware items
        │   └── ui.jsx             # Badge, Input, Textarea, Select, Spinner, EmptyState
        │
        └── pages/
            ├── Auth.jsx           # Login, Register Customer, Register Company
            ├── Dashboard.jsx      # Agent dashboard — stats + recent tickets
            ├── Tickets.jsx        # Ticket list with filters (agent view)
            ├── TicketDetail.jsx   # Full ticket thread, AI handoff, reply, sidebar
            ├── NewTicket.jsx      # Customer ticket submission form
            ├── MyTickets.jsx      # Customer's own ticket list
            ├── Chat.jsx           # AI chat widget (WebSocket + HTTP fallback)
            ├── KnowledgeBase.jsx  # KB article manager with Resync AI button
            ├── Agents.jsx         # Team management, invite creation, remove agents
            ├── InviteRegister.jsx # Agent registration via invite link
            └── Profile.jsx        # Account details, edit name, change password
```

---

## Quick start

### 1. Get a Groq API key
Free at [https://console.groq.com](https://console.groq.com)

### 2. Configure environment
```bash
cp .env.example .env
# Edit .env — set GROQ_API_KEY
```

`.env` contents:
```
GROQ_API_KEY=gsk_your_key_here
SECRET_KEY=change_this_to_a_long_random_string
```

### 3. Start with Docker Compose
```bash
docker compose up --build
```

### 4. Access
| Service | URL |
|---|---|
| Frontend | http://localhost:5173 |
| Backend API | http://localhost:8000 |
| API docs (Swagger) | http://localhost:8000/docs |

---

## First-time setup

### Register your company
1. Go to http://localhost:5173/register/company
2. Fill in company details + create your admin account
3. You'll be redirected to the agent dashboard

### Add knowledge base articles
1. Go to **Knowledge Base** in the sidebar
2. Add articles about your product, FAQs, processes
3. Click **Resync AI** to embed them into the vector store
4. The AI chat and ticket replies will now use this content

### Invite agents
1. Go to **Agents** → **Invite agent**
2. Copy the invite link and send it to your agent
3. They visit the link, register, and immediately have access

### Register as a customer (test)
1. Go to http://localhost:5173/register/customer
2. Submit a ticket — AI will respond automatically within seconds

---

## Database migrations

If you already have data and update to a newer version, run these SQL commands:

```bash
# Connect to Postgres
docker compose exec postgres psql -U supportai -d supportai

# Run migrations
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS mode VARCHAR DEFAULT 'ai';
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS ai_active BOOLEAN DEFAULT true;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS transferred_at TIMESTAMP;

CREATE TABLE IF NOT EXISTS invites (
  id SERIAL PRIMARY KEY,
  token VARCHAR UNIQUE NOT NULL,
  company_id INTEGER REFERENCES companies(id),
  email VARCHAR,
  role VARCHAR DEFAULT 'agent',
  used BOOLEAN DEFAULT false,
  created_by_id INTEGER REFERENCES users(id),
  created_at TIMESTAMP DEFAULT NOW(),
  expires_at TIMESTAMP NOT NULL
);
```

---

## API reference

### Auth
| Method | Endpoint | Description |
|---|---|---|
| POST | `/auth/register/customer` | Register customer |
| POST | `/auth/login` | Login (all roles) |
| GET | `/auth/me` | Get current user |
| PATCH | `/auth/me` | Update profile name |
| POST | `/auth/change-password` | Change password |

### Companies
| Method | Endpoint | Description |
|---|---|---|
| POST | `/companies/` | Create company + admin account |
| GET | `/companies/` | List all companies |
| GET | `/companies/{id}/stats` | Dashboard stats |
| GET | `/companies/{id}/agents` | List agents |
| DELETE | `/companies/{id}/agents/{agent_id}` | Remove agent |

### Tickets
| Method | Endpoint | Description |
|---|---|---|
| POST | `/tickets/` | Create ticket (triggers AI pipeline) |
| GET | `/tickets/` | List tickets (role-filtered) |
| GET | `/tickets/{id}` | Get ticket with messages |
| PATCH | `/tickets/{id}` | Update status / priority / assignee |
| POST | `/tickets/{id}/messages` | Add reply or internal note |
| POST | `/tickets/{id}/transfer-to-human` | Transfer from AI to human agent |
| POST | `/tickets/{id}/reactivate-ai` | Re-enable AI on a ticket |
| POST | `/tickets/{id}/retry-ai` | Manually trigger AI processing |

### Knowledge Base
| Method | Endpoint | Description |
|---|---|---|
| GET | `/kb/{company_id}` | List published articles |
| POST | `/kb/{company_id}` | Create + embed article |
| PUT | `/kb/{company_id}/{id}` | Update + re-embed article |
| DELETE | `/kb/{company_id}/{id}` | Delete article + vector |
| POST | `/kb/{company_id}/resync` | Re-embed all articles |
| GET | `/kb/{company_id}/debug` | DB vs vector store counts |

### AI
| Method | Endpoint | Description |
|---|---|---|
| POST | `/ai/chat` | Anonymous AI chat |
| POST | `/ai/chat/authenticated` | Authenticated chat with ticket context |
| POST | `/ai/regenerate-reply/{id}` | Regenerate AI reply for a ticket |
| WS | `/ai/ws/chat/{company_id}` | WebSocket chat (pass `?token=` for auth) |

### Invites
| Method | Endpoint | Description |
|---|---|---|
| POST | `/invites/` | Create invite link (admin only) |
| GET | `/invites/` | List invites for company |
| DELETE | `/invites/{id}` | Revoke invite |
| GET | `/invites/validate/{token}` | Validate token (public) |
| POST | `/invites/register` | Register via invite token |

---

## User roles

| Role | Can do |
|---|---|
| `customer` | Submit tickets, chat with AI, view own tickets, transfer to human |
| `agent` | All customer actions + view all company tickets, reply, internal notes, update status |
| `admin` | All agent actions + KB management, invite/remove agents, company settings |

---

## AI handoff flow

```
Customer submits ticket
        ↓
AI processes (LangGraph) → posts reply in thread
        ↓
Customer sees reply + "AI is handling your ticket" banner
        ↓
Customer clicks "Transfer to human" (optional)
        ↓
ticket.mode = 'human', ticket.ai_active = false
System message posted: "Transferred to human agent"
        ↓
Agent sees "Human agent mode" banner
AI suggested reply panel hidden
Agent has full control
```

---

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `GROQ_API_KEY` | — | **Required.** Get at console.groq.com |
| `SECRET_KEY` | `supersecretkey123changeme` | JWT signing secret — change in production |
| `DATABASE_URL` | `postgresql+asyncpg://supportai:supportai123@localhost:5432/supportai` | Postgres connection |
| `REDIS_URL` | `redis://localhost:6379` | Redis connection |
| `CHROMA_PERSIST_PATH` | `./chroma_data` | ChromaDB local storage path |
| `GROQ_MODEL` | `llama3-70b-8192` | Groq model to use |

---

## Snapshots

<img width="2930" height="1650" alt="image" src="https://github.com/user-attachments/assets/735d3734-707b-490d-941d-bc05ec6e8eb2" />
<img width="2920" height="1660" alt="image" src="https://github.com/user-attachments/assets/682d266e-4542-4361-b372-3c41a52cd24e" />
<img width="2920" height="1666" alt="image" src="https://github.com/user-attachments/assets/250f5ae7-ed73-47c6-b381-ff1a285248a8" />
<img width="1464" height="1622" alt="image" src="https://github.com/user-attachments/assets/abcb371c-61a0-4834-9f58-387c37098165" />
<img width="2926" height="1660" alt="image" src="https://github.com/user-attachments/assets/28967ca3-1948-403e-b3bf-c235fbbacf1d" />
<img width="1231" height="827" alt="Screenshot 2026-06-03 at 10 20 19 PM" src="https://github.com/user-attachments/assets/7d4aaf95-45c5-4a94-a681-a47b651da4db" />
<img width="1032" height="316" alt="Screenshot 2026-06-03 at 10 21 34 PM" src="https://github.com/user-attachments/assets/ac23cfe2-2b71-47c1-b861-60ddd3ae58a1" />
<img width="1224" height="401" alt="Screenshot 2026-06-03 at 10 21 17 PM" src="https://github.com/user-attachments/assets/da67c5ec-389a-4afd-99ce-e66e6812d07d" />





