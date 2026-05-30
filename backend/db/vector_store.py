"""
Vector store using chromadb.PersistentClient + fastembed.
fastembed is CPU-only, ~50MB download vs sentence-transformers' 2GB PyTorch/CUDA.
"""
import os
import chromadb
from fastembed import TextEmbedding
from core.config import get_settings

settings = get_settings()

_chroma_client = None
_embedding_model = None

CHROMA_PATH = os.environ.get("CHROMA_PERSIST_PATH", "./chroma_data")
# fastembed model — fast, CPU-only, 50MB
FASTEMBED_MODEL = "BAAI/bge-small-en-v1.5"


def get_chroma_client():
    global _chroma_client
    if _chroma_client is None:
        os.makedirs(CHROMA_PATH, exist_ok=True)
        _chroma_client = chromadb.PersistentClient(path=CHROMA_PATH)
    return _chroma_client


def get_embedding_model():
    global _embedding_model
    if _embedding_model is None:
        _embedding_model = TextEmbedding(model_name=FASTEMBED_MODEL)
    return _embedding_model


def get_or_create_collection(company_id: int):
    return get_chroma_client().get_or_create_collection(
        name=f"kb_company_{company_id}"
    )


def embed_texts(texts: list[str]) -> list[list[float]]:
    model = get_embedding_model()
    # fastembed returns a generator — convert to list
    return [emb.tolist() for emb in model.embed(texts)]


def _clean_metadata(metadata: dict) -> dict:
    out = {}
    for k, v in (metadata or {}).items():
        if isinstance(v, (str, int, float, bool)):
            out[k] = v
        elif v is None:
            out[k] = ""
        else:
            out[k] = str(v)
    return out


def add_to_knowledge_base(company_id: int, doc_id: str, content: str, metadata: dict = None):
    collection = get_or_create_collection(company_id)
    embedding = embed_texts([content])[0]
    collection.upsert(
        ids=[doc_id],
        embeddings=[embedding],
        documents=[content],
        metadatas=[_clean_metadata(metadata)],
    )


def search_knowledge_base(company_id: int, query: str, n_results: int = 4) -> list[dict]:
    try:
        collection = get_or_create_collection(company_id)
        count = collection.count()
        if count == 0:
            return []

        query_embedding = embed_texts([query])[0]
        results = collection.query(
            query_embeddings=[query_embedding],
            n_results=min(n_results, count),
            include=["documents", "metadatas", "distances"],
        )

        docs = []
        for i, doc in enumerate(results["documents"][0]):
            docs.append({
                "content": doc,
                "metadata": results["metadatas"][0][i] if results["metadatas"] else {},
                "distance": results["distances"][0][i] if results["distances"] else 0,
            })
        docs.sort(key=lambda x: x["distance"])
        return docs

    except Exception as e:
        print(f"[VectorStore] search error: {e}")
        return []


def delete_from_knowledge_base(company_id: int, doc_id: str):
    try:
        get_or_create_collection(company_id).delete(ids=[doc_id])
    except Exception as e:
        print(f"[VectorStore] delete error: {e}")


def list_collection_ids(company_id: int) -> list[str]:
    try:
        result = get_or_create_collection(company_id).get(include=[])
        return result.get("ids", [])
    except Exception:
        return []


def collection_count(company_id: int) -> int:
    try:
        return get_or_create_collection(company_id).count()
    except Exception:
        return 0