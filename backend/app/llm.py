"""Asks a free open-weight model for a JSON answer. Groq first, OpenRouter if Groq fails."""

import json
import time

import httpx

from app.config import settings

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
# Each free Groq model has its own daily token limit. When one runs out, we use the next.
GROQ_BACKUP_MODELS = ["openai/gpt-oss-20b", "qwen/qwen3.8-27b"]
RATE_LIMIT_RETRIES = 6
DEFAULT_WAIT_SECONDS = 15
# A short wait means "too fast this minute". A long one means "out of tokens for today": move on instead.
MAX_WAIT_SECONDS = 90


def call_provider(url: str, api_key: str, request_body: dict) -> dict:
    for attempt in range(RATE_LIMIT_RETRIES):
        response = httpx.post(url, headers={"Authorization": f"Bearer {api_key}"}, json=request_body, timeout=90)
        # Free plans allow only a few thousand tokens a minute, so wait as long as the provider asks, then retry.
        wait_seconds = float(response.headers.get("retry-after", DEFAULT_WAIT_SECONDS))
        if response.status_code == 429 and attempt < RATE_LIMIT_RETRIES - 1 and wait_seconds <= MAX_WAIT_SECONDS:
            time.sleep(wait_seconds + 1)
            continue
        response.raise_for_status()
        return json.loads(response.json()["choices"][0]["message"]["content"])
    raise RuntimeError("unreachable")


def ask_for_json(system_prompt: str, user_prompt: str, reasoning_effort: str = "low") -> dict:
    """reasoning_effort "low" keeps big batch jobs under the free limits; "medium" thinks harder for one-off reads."""
    common_body = {
        "messages": [{"role": "system", "content": system_prompt}, {"role": "user", "content": user_prompt}],
        "response_format": {"type": "json_object"},
        "temperature": 0.2,
    }
    groq_bodies = [
        {**common_body, "model": model, **({"reasoning_effort": reasoning_effort} if model.startswith("openai/") else {})}
        for model in [settings.groq_model, *GROQ_BACKUP_MODELS]
    ]
    providers = [(GROQ_URL, settings.groq_api_key, body) for body in groq_bodies] + [
        (OPENROUTER_URL, settings.openrouter_api_key, {**common_body, "model": settings.openrouter_model}),
    ]
    last_error = None
    for url, api_key, request_body in providers:
        if not api_key:
            continue
        try:
            return call_provider(url, api_key, request_body)
        except (httpx.HTTPError, json.JSONDecodeError, KeyError) as error:
            last_error = error
    raise RuntimeError(f"All AI providers failed: {last_error}")
