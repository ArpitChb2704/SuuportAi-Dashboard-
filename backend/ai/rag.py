import json
from langchain_groq import ChatGroq
from langchain_core.messages import HumanMessage, SystemMessage, AIMessage
from db.vector_store import search_knowledge_base
from ai.prompts import (
    GENERATE_REPLY_PROMPT, KB_CONTEXT_TEMPLATE,
    CHAT_SYSTEM_PROMPT, CLASSIFY_TICKET_PROMPT,
)
from core.config import get_settings

settings = get_settings()


def get_llm(temperature: float = 0.7):
    return ChatGroq(
        api_key=settings.GROQ_API_KEY,
        model_name=settings.GROQ_MODEL,
        temperature=temperature,
    )


def classify_ticket(title: str, description: str) -> dict:
    """Classify ticket priority, category, and generate summary."""
    try:
        llm = get_llm(temperature=0.1)
        prompt = CLASSIFY_TICKET_PROMPT.format(title=title, description=description)
        response = llm.invoke([HumanMessage(content=prompt)])
        text = response.content.strip()
        if text.startswith("```"):
            text = text.split("```")[1]
            if text.startswith("json"):
                text = text[4:]
        return json.loads(text.strip())
    except Exception as e:
        print(f"[AI] Classification error: {e}")
        return {"priority": "medium", "category": "general", "summary": title, "sentiment": "neutral"}


def generate_ai_reply(title: str, description: str, company_id: int) -> str:
    """Generate AI reply using RAG from the company's knowledge base."""
    try:
        kb_docs = search_knowledge_base(company_id, f"{title} {description}", n_results=4)
        kb_context = ""
        if kb_docs:
            articles_text = "\n\n".join([
                f"Article: {doc['content'][:600]}"
                for doc in kb_docs
            ])
            if articles_text:
                kb_context = KB_CONTEXT_TEMPLATE.format(articles=articles_text)

        llm = get_llm(temperature=0.7)
        prompt = GENERATE_REPLY_PROMPT.format(
            title=title, description=description, kb_context=kb_context,
        )
        response = llm.invoke([HumanMessage(content=prompt)])
        return response.content.strip()
    except Exception as e:
        print(f"[AI] Reply generation error: {e}")
        return ""


def _build_kb_context(company_id: int, query: str) -> str:
    """Search KB and build a context string. Falls back gracefully."""
    kb_docs = search_knowledge_base(company_id, query, n_results=4)
    if not kb_docs:
        return ""

    lines = ["Relevant knowledge base articles:"]
    for doc in kb_docs:
        title = doc.get("metadata", {}).get("title", "Article")
        lines.append(f"\n[{title}]\n{doc['content'][:600]}")

    return "\n".join(lines)


def chat_with_ai(
    company_id: int,
    company_name: str,
    user_message: str,
    chat_history: list,
    customer_tickets: list | None = None,
) -> str:
    """Chat with AI bot — KB + ticket context + action capability."""
    try:
        kb_context = _build_kb_context(company_id, user_message) or \
            "No knowledge base articles found. Answer from general knowledge if possible."

        ticket_context = ""
        if customer_tickets:
            lines = ["Customer's tickets:"]
            for t in customer_tickets[:10]:
                lines.append(
                    f"  Ticket #{t['id']} | \"{t['title']}\" | "
                    f"Status: {t['status']} | Priority: {t['priority']} | "
                    f"Category: {t['category']} | Created: {t['created_at']}"
                )
            ticket_context = "\n".join(lines)
        else:
            ticket_context = "Customer is not logged in — no ticket data available."

        system_prompt = CHAT_SYSTEM_PROMPT.format(
            company_name=company_name,
            kb_context=kb_context,
            ticket_context=ticket_context,
        )

        messages = [SystemMessage(content=system_prompt)]
        for msg in chat_history[-8:]:
            if msg["role"] == "user":
                messages.append(HumanMessage(content=msg["content"]))
            else:
                messages.append(AIMessage(content=msg["content"]))
        messages.append(HumanMessage(content=user_message))

        llm = get_llm(temperature=0.7)
        response = llm.invoke(messages)
        return response.content.strip()
    except Exception as e:
        print(f"[AI] Chat error: {e}")
        return "I'm sorry, I'm having trouble connecting right now. Please try again or create a support ticket."
