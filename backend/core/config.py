from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    APP_NAME: str = "SupportAI"
    DEBUG: bool = True
    SECRET_KEY: str = "supersecretkey123changeme"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24

    DATABASE_URL: str = "postgresql+asyncpg://supportai:supportai123@localhost:5432/supportai"
    REDIS_URL: str = "redis://localhost:6379"
    CHROMA_PERSIST_PATH: str = "./chroma_data"

    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "llama3-70b-8192"

    class Config:
        env_file = ".env"


@lru_cache()
def get_settings():
    return Settings()