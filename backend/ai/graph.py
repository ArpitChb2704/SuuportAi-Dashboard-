"""
LangGraph workflow:
  new ticket → classify → search KB → generate reply → done

Each node is a function that takes/returns the graph state dict.
"""
from typing import TypedDict, Optional
from langgraph.graph import StateGraph, END
from ai.rag import classify_ticket, generate_ai_reply
from db.vector_store import search_knowledge_base


class TicketState(TypedDict):
    ticket_id: int
    title: str
    description: str
    company_id: int
    # outputs filled by nodes
    priority: Optional[str]
    category: Optional[str]
    summary: Optional[str]
    sentiment: Optional[str]
    kb_results: Optional[list]
    suggested_reply: Optional[str]
    error: Optional[str]


def classify_node(state: TicketState) -> TicketState:
    """Classify the ticket: priority, category, summary."""
    try:
        result = classify_ticket(state["title"], state["description"])
        return {
            **state,
            "priority": result.get("priority", "medium"),
            "category": result.get("category", "general"),
            "summary": result.get("summary", state["title"]),
            "sentiment": result.get("sentiment", "neutral"),
        }
    except Exception as e:
        return {**state, "error": str(e), "priority": "medium", "category": "general"}


def search_kb_node(state: TicketState) -> TicketState:
    """Search the company KB for relevant articles."""
    try:
        query = f"{state['title']} {state['description']}"
        results = search_knowledge_base(state["company_id"], query, n_results=3)
        return {**state, "kb_results": results}
    except Exception as e:
        return {**state, "kb_results": [], "error": str(e)}


def generate_reply_node(state: TicketState) -> TicketState:
    """Generate an AI-suggested reply using RAG."""
    try:
        reply = generate_ai_reply(
            title=state["title"],
            description=state["description"],
            company_id=state["company_id"],
        )
        return {**state, "suggested_reply": reply}
    except Exception as e:
        return {**state, "suggested_reply": "", "error": str(e)}


def should_generate_reply(state: TicketState) -> str:
    """Decide whether to generate a reply based on KB results."""
    # Always try to generate a reply
    return "generate"


def build_ticket_workflow():
    """Build and compile the LangGraph ticket processing workflow."""
    workflow = StateGraph(TicketState)

    workflow.add_node("classify", classify_node)
    workflow.add_node("search_kb", search_kb_node)
    workflow.add_node("generate_reply", generate_reply_node)

    workflow.set_entry_point("classify")
    workflow.add_edge("classify", "search_kb")
    workflow.add_conditional_edges(
        "search_kb",
        should_generate_reply,
        {"generate": "generate_reply"},
    )
    workflow.add_edge("generate_reply", END)

    return workflow.compile()


# Singleton compiled workflow
_workflow = None


def get_workflow():
    global _workflow
    if _workflow is None:
        _workflow = build_ticket_workflow()
    return _workflow


async def process_ticket(ticket_id: int, title: str, description: str, company_id: int) -> dict:
    """Run the full ticket processing workflow."""
    workflow = get_workflow()
    initial_state: TicketState = {
        "ticket_id": ticket_id,
        "title": title,
        "description": description,
        "company_id": company_id,
        "priority": None,
        "category": None,
        "summary": None,
        "sentiment": None,
        "kb_results": None,
        "suggested_reply": None,
        "error": None,
    }
    result = workflow.invoke(initial_state)
    return result
