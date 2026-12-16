import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import text

from app.config import settings
from app.db import engine

supabase_public_keys = jwt.PyJWKClient(f"{settings.supabase_url}/auth/v1/.well-known/jwks.json", cache_keys=True)
bearer_token = HTTPBearer()
users_with_profile: set[str] = set()


def current_user(credentials: HTTPAuthorizationCredentials = Depends(bearer_token)) -> dict:
    token = credentials.credentials
    try:
        signing_key = supabase_public_keys.get_signing_key_from_jwt(token).key
        # Leeway, so a server clock a few seconds behind Supabase's does not reject a brand-new token.
        claims = jwt.decode(token, signing_key, algorithms=["ES256"], audience="authenticated", leeway=30)
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Please sign in again.")

    user = {"id": claims["sub"], "email": claims.get("email") or ""}
    # Its own transaction, so the profile row stays even if this request fails; cached to skip the query next time.
    if user["id"] not in users_with_profile:
        with engine.begin() as profile_db:
            profile_db.execute(
                text("insert into profiles (user_id, email) values (:id, :email) on conflict (user_id) do nothing"),
                user,
            )
        users_with_profile.add(user["id"])
    return user
