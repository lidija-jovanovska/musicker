from fastapi import APIRouter, Depends, Query

from dependencies import get_spotify_client
from spotify_client import SpotifyClient

router = APIRouter()

_VALID_TYPES = {"track", "artist", "album", "playlist"}


@router.get("/search")
async def search(
    q: str = Query(..., min_length=1, description="Search query"),
    types: str = Query("track,artist,album", description="Comma-separated result types"),
    limit: int = Query(20, ge=1, le=50),
    market: str = Query("US"),
    spotify: SpotifyClient = Depends(get_spotify_client),
):
    requested = [t.strip() for t in types.split(",") if t.strip() in _VALID_TYPES]
    if not requested:
        requested = ["track"]
    return await spotify.search(q, requested, limit=limit, market=market)
