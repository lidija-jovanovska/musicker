"""
Spotify Authorization Code flow.

The client secret never leaves the server.
Redirect URIs use http://127.0.0.1 (not localhost) per Spotify policy.
"""

import base64
import os
import secrets
import time

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse

router = APIRouter()

SPOTIFY_AUTH_URL = "https://accounts.spotify.com/authorize"
SPOTIFY_TOKEN_URL = "https://accounts.spotify.com/api/token"

CLIENT_ID = os.getenv("SPOTIFY_CLIENT_ID", "")
CLIENT_SECRET = os.getenv("SPOTIFY_CLIENT_SECRET", "")
REDIRECT_URI = os.getenv("SPOTIFY_REDIRECT_URI", "http://127.0.0.1:8000/auth/callback")
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://127.0.0.1:5173")

# Minimum scopes required for the app's features.
SCOPES = " ".join(
    [
        "user-top-read",
        "playlist-read-private",
        "playlist-modify-public",
        "playlist-modify-private",
    ]
)


def _basic_auth_header() -> str:
    credentials = f"{CLIENT_ID}:{CLIENT_SECRET}"
    return "Basic " + base64.b64encode(credentials.encode()).decode()


@router.get("/login")
async def login(request: Request) -> JSONResponse:
    """
    Returns the Spotify authorization URL.
    A random state token is stored in the session to prevent CSRF.
    """
    if not CLIENT_ID:
        raise HTTPException(500, "SPOTIFY_CLIENT_ID is not configured")

    state = secrets.token_urlsafe(16)
    request.session["oauth_state"] = state

    params = {
        "client_id": CLIENT_ID,
        "response_type": "code",
        "redirect_uri": REDIRECT_URI,
        "state": state,
        "scope": SCOPES,
    }
    query_string = "&".join(f"{k}={v}" for k, v in params.items())
    return JSONResponse({"url": f"{SPOTIFY_AUTH_URL}?{query_string}"})


@router.get("/callback")
async def callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
) -> RedirectResponse:
    """
    Spotify redirects here after the user grants (or denies) access.
    Exchanges the authorization code for access + refresh tokens.
    """
    if error:
        return RedirectResponse(f"{FRONTEND_URL}/?auth_error={error}")

    stored_state = request.session.pop("oauth_state", None)
    if not state or state != stored_state:
        raise HTTPException(400, "State mismatch — possible CSRF attempt")

    if not code:
        raise HTTPException(400, "Missing authorization code")

    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.post(
            SPOTIFY_TOKEN_URL,
            headers={
                "Authorization": _basic_auth_header(),
                "Content-Type": "application/x-www-form-urlencoded",
            },
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": REDIRECT_URI,
            },
        )

    if not response.is_success:
        raise HTTPException(400, f"Token exchange failed: {response.text}")

    tokens = response.json()
    _store_tokens(request, tokens)

    return RedirectResponse(f"{FRONTEND_URL}/?auth=success")


@router.get("/me")
async def get_me(request: Request) -> JSONResponse:
    """Returns 200 if the session has a valid (non-expired) token, else 401."""
    access_token = request.session.get("access_token")
    if not access_token:
        raise HTTPException(401, "Not authenticated")

    expires_at = float(request.session.get("expires_at", 0))
    if time.time() > expires_at:
        raise HTTPException(401, "Token expired — please log in again")

    return JSONResponse({"authenticated": True})


@router.post("/logout")
async def logout(request: Request) -> JSONResponse:
    request.session.clear()
    return JSONResponse({"message": "Logged out successfully"})


# ------------------------------------------------------------------ #
# Helpers (used by dependencies.py)                                   #
# ------------------------------------------------------------------ #

def _store_tokens(request: Request, tokens: dict) -> None:
    request.session["access_token"] = tokens["access_token"]
    request.session["expires_at"] = str(time.time() + tokens["expires_in"])
    if "refresh_token" in tokens:
        request.session["refresh_token"] = tokens["refresh_token"]


async def exchange_refresh_token(refresh_token: str) -> dict:
    """
    Uses the refresh token to obtain a new access token.
    Spotify may or may not issue a new refresh token; we keep both cases.
    """
    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.post(
            SPOTIFY_TOKEN_URL,
            headers={
                "Authorization": _basic_auth_header(),
                "Content-Type": "application/x-www-form-urlencoded",
            },
            data={
                "grant_type": "refresh_token",
                "refresh_token": refresh_token,
            },
        )

    if not response.is_success:
        raise HTTPException(401, "Token refresh failed — please log in again")

    return response.json()
