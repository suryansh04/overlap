import json

from sqlalchemy import text

from app.db import engine

RANKING_WEIGHTS = {
    "school": 30, "same_degree": 10, "employer": 25, "skill": 5, "skill_max": 20,
    "interest": 15, "city": 10, "hiring": 10, "role": 5, "verified_email": 3,
}


# Called whenever the user's profile or facts change. Each run keeps the weights it used, so a ranking
# can be explained later; only the newest run keeps its matches, or every click would copy all founders again.
def refresh_ranking(db, user_id: str):
    run_id = db.execute(
        text("insert into match_runs (user_id, weights) values (:user_id, cast(:weights as jsonb)) returning id"),
        {"user_id": user_id, "weights": json.dumps(RANKING_WEIGHTS)},
    ).scalar()
    db.execute(
        text("""
        insert into matches (run_id, user_id, person_id, score, rank, reasons)
        select :run_id, :user_id, person_id, score, row_number() over (order by score desc, person_id), reasons
        from rank_people(:user_id, cast(:weights as jsonb))
        """),
        {"run_id": run_id, "user_id": user_id, "weights": json.dumps(RANKING_WEIGHTS)},
    )
    db.execute(text("delete from matches where user_id = :user_id and run_id <> :run_id"), {"user_id": user_id, "run_id": run_id})


# New founders appear on People only after a ranking runs, so this is run after every data import.
def refresh_all_rankings():
    with engine.connect() as db:
        user_ids = db.execute(text("select user_id from profiles where onboarded_at is not null")).scalars().all()
    for user_id in user_ids:
        with engine.begin() as db:
            refresh_ranking(db, user_id)
    print(f"Re-ranked founders for {len(user_ids)} users.")
