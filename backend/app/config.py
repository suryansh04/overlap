from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = ""
    frontend_url: str = "http://localhost:5173"
    supabase_url: str = ""

    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    openrouter_api_key: str = ""
    openrouter_model: str = "google/gemma-4-31b-it:free"

    firecrawl_api_key: str = ""
    email_verifier_api_key: str = ""

    # Demo sender: a Brevo key and a sender address confirmed in Brevo. Demo emails only ever go to the signed-in user.
    brevo_api_key: str = ""
    demo_sender_email: str = ""


settings = Settings()

# We only ever use free AI models. Fail at startup instead of running up a bill.
if not settings.openrouter_model.endswith(":free"):
    raise ValueError(f"OPENROUTER_MODEL must be a free model ending in ':free', got {settings.openrouter_model}")
