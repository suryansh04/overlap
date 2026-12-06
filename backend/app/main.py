from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings

app = FastAPI(title="Proofr Outreach API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url],
    allow_methods=["*"],
    allow_headers=["*"],
)


# UptimeRobot pings this every 5 minutes so the free Render server never falls asleep.
@app.get("/health")
def health_check():
    return {"status": "ok"}
