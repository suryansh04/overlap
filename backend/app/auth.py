"""Checks the Supabase sign-in token on every request and returns who is calling."""

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import text

from app.config import settings
from app.db import engine

# Supabase signs tokens with a private key and publishes the public keys here. We cache them.
supabase_public_keys = jwt.PyJWKClient(f"{settings.supabase_url}/auth/v1/.well-known/jwks.json", cache_keys=True)
bearer_token = HTTPBearer()
users_with_profile: set[str] = set()


def current_user(credentials: HTTPAuthorizationCredentials = Depends(bearer_token)) -> dict:
    token = credentials.credentials
    try:
        signing_key = supabase_public_keys.get_signing_key_from_jwt(token).key
        claims = jwt.decode(token, signing_key, algorithms=["ES256"], audience="authenticated")
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Please sign in again.")

    user = {"id": claims["sub"], "email": claims.get("email") or ""}
    # The first request after sign-up creates the user's profile row, saved at once in its own transaction,
    # so it stays even if the rest of this request fails. We remember who has one to skip this trip later.
    if user["id"] not in users_with_profile:
        with engine.begin() as profile_db:
            profile_db.execute(
                text("insert into profiles (user_id, email) values (:id, :email) on conflict (user_id) do nothing"),
                user,
            )
        users_with_profile.add(user["id"])
    return user
