"""Ranks every founder for one user. The scoring itself lives in the SQL function rank_people."""

import json

from sqlalchemy import text

RANKING_WEIGHTS = {
    "school": 30, "same_degree": 10, "employer": 25, "skill": 5, "skill_max": 20,
    "interest": 15, "city": 10, "hiring": 10, "role": 5, "verified_email": 3,
}


def refresh_ranking(db, user_id: str):
    """Saves a new ranking run with the weights it used, so any ranking can be explained later.
    Called whenever the user's profile or facts change."""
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
