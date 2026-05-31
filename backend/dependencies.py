"""
FastAPI dependency that provides an authenticated SpotifyClient.

Automatically refreshes the access token when it is within 60 seconds
of expiry, so API routes never have to deal with token management.
"""

import time

from fastapi import HTTPException, Request

from auth import exchange_refresh_token
from spotify_client import SpotifyClient


async def get_spotify_client(request: Request) -> SpotifyClient:
    access_token = request.session.get("access_token")
    expires_at = float(request.session.get("expires_at", 0))
    refresh_token = request.session.get("refresh_token")

    if not access_token:
        raise HTTPException(401, "Not authenticated. Please log in.")

    # Proactively refresh when less than 60 seconds remain.
    if time.time() > expires_at - 60:
        if not refresh_token:
            raise HTTPException(401, "Session expired. Please log in again.")

        tokens = await exchange_refresh_token(refresh_token)
        access_token = tokens["access_token"]
        request.session["access_token"] = access_token
        request.session["expires_at"] = str(time.time() + tokens["expires_in"])
        if "refresh_token" in tokens:
            request.session["refresh_token"] = tokens["refresh_token"]

    return SpotifyClient(access_token)
