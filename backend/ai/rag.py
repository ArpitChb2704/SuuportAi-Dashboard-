import json
from langchain_groq import ChatGroq
from langchain_core.messages import HumanMessage, SystemMessage, AIMessage
from db.vector_store import search_knowledge_base
from ai.prompts import (
    PROFESSIONAL_REPLY_PROMPT, TROUBLESHOOTING_REPLY_PROMPT,
    ESCALATION_REPLY_PROMPT, KB_CONTEXT_TEMPLATE,
    CHAT_SYSTEM_PROMPT, CLASSIFY_TICKET_PROMPT,
)
from core.config import get_settings

settings = get_settings()

REPLY_PROMPTS = {
    "professional": PROFESSIONAL_REPLY_PROMPT,
    "troubleshooting": TROUBLESHOOTING_REPLY_PROMPT,
    "escalation": ESCALATION_REPLY_PROMPT,
}


def get_llm(temperature: float = 0.7):
    return ChatGroq(
        api_key=settings.GROQ_API_KEY,
        model_name=settings.GROQ_MODEL,
        temperature=temperature,
    )


def classify_ticket(title: str, description: str) -> dict:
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


def _build_kb_context(company_id: int, query: str) -> str:
    kb_docs = search_knowledge_base(company_id, query, n_results=4)
    if not kb_docs:
        return ""
    lines = ["Relevant knowledge base articles:"]
    for doc in kb_docs:
        title = doc.get("metadata", {}).get("title", "Article")
        lines.append(f"\n[{title}]\n{doc['content'][:600]}")
    return "\n".join(lines)


def generate_smart_reply(
    title: str,
    description: str,
    company_id: int,
    reply_type: str = "professional",
    conversation: list[dict] | None = None,
) -> str:
    """
    Generate a reply of a specific type: professional | troubleshooting | escalation.
    conversation = list of {sender, content} dicts for full context.
    """
    try:
        kb_context = _build_kb_context(company_id, f"{title} {description}") or \
            "No specific KB articles found."

        # Build conversation summary for context
        conv_text = ""
        if conversation:
            lines = []
            for msg in conversation[-6:]:  # last 6 messages for context
                role = msg.get("sender", "Unknown")
                lines.append(f"{role}: {msg.get('content', '')[:300]}")
            conv_text = "\n".join(lines)
        else:
            conv_text = f"Customer: {description}"

        prompt_template = REPLY_PROMPTS.get(reply_type, PROFESSIONAL_REPLY_PROMPT)
        prompt = prompt_template.format(
            title=title,
            description=description,
            conversation=conv_text,
            kb_context=f"KB Articles:\n{kb_context}" if kb_context else "",
        )

        llm = get_llm(temperature=0.7)
        response = llm.invoke([HumanMessage(content=prompt)])
        return response.content.strip()
    except Exception as e:
        print(f"[AI] Smart reply error ({reply_type}): {e}")
        return ""


def generate_ai_reply(title: str, description: str, company_id: int) -> str:
    """Default auto-reply — professional type."""
    return generate_smart_reply(title, description, company_id, "professional")


def chat_with_ai(
    company_id: int,
    company_name: str,
    user_message: str,
    chat_history: list,
    customer_tickets: list | None = None,
) -> str:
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