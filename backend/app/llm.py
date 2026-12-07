import json
import time

import httpx

from app.config import settings

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
# Each free Groq model has its own limits. When one is busy or used up, we try the next.
GROQ_BACKUP_MODELS = ["openai/gpt-oss-20b", "qwen/qwen3.8-27b"]
RATE_LIMIT_RETRIES = 6
DEFAULT_WAIT_SECONDS = 15
# A short wait means "too fast this minute". A long one means "out of tokens for today": move on instead.
MAX_WAIT_SECONDS = 90
BATCH_TIMEOUT_SECONDS = 90
# Someone is looking at a spinner, so a slow model is skipped sooner.
WAITING_PERSON_TIMEOUT_SECONDS = 30


def call_provider(url: str, api_key: str, request_body: dict, wait_when_busy: bool) -> dict:
    attempts = RATE_LIMIT_RETRIES if wait_when_busy else 1
    for attempt in range(attempts):
        response = httpx.post(
            url,
            headers={"Authorization": f"Bearer {api_key}"},
            json=request_body,
            timeout=BATCH_TIMEOUT_SECONDS if wait_when_busy else WAITING_PERSON_TIMEOUT_SECONDS,
        )
        wait_seconds = float(response.headers.get("retry-after", DEFAULT_WAIT_SECONDS))
        if response.status_code == 429 and attempt < attempts - 1 and wait_seconds <= MAX_WAIT_SECONDS:
            time.sleep(wait_seconds + 1)
            continue
        response.raise_for_status()
        answer = json.loads(response.json()["choices"][0]["message"]["content"])
        if not isinstance(answer, dict):
            raise ValueError("The model answered with JSON that is not an object.")
        return answer
    raise RuntimeError("unreachable")


# Groq first, OpenRouter if every Groq model fails. Batch jobs wait out the free per-minute limits;
# when a person is waiting on screen (wait_when_busy=False), we move to the next model at once instead.
def ask_for_json(system_prompt: str, user_prompt: str, wait_when_busy: bool = True) -> dict:
    common_body = {
        "messages": [{"role": "system", "content": system_prompt}, {"role": "user", "content": user_prompt}],
        "response_format": {"type": "json_object"},
        "temperature": 0.2,
    }
    groq_bodies = [
        # Low reasoning effort keeps each call small, so we stay under the free tokens-per-minute limit.
        {**common_body, "model": model, **({"reasoning_effort": "low"} if model.startswith("openai/") else {})}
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
            return call_provider(url, api_key, request_body, wait_when_busy)
        except (httpx.HTTPError, json.JSONDecodeError, KeyError, IndexError, TypeError, ValueError) as error:
            last_error = error
    raise RuntimeError(f"All AI providers failed: {last_error}")
