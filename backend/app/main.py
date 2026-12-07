from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routes import dashboard, drafts, people, pipeline, profile, stats

app = FastAPI(title="Overlap API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(profile.router)
app.include_router(people.router)
app.include_router(drafts.router)
app.include_router(pipeline.router)
app.include_router(dashboard.router)
app.include_router(stats.router)


# UptimeRobot pings this every 5 minutes so the free Render server never falls asleep.
@app.get("/health")
def health_check():
    return {"status": "ok"}
