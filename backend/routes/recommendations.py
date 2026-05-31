"""
Personalised recommendations without the deprecated /recommendations endpoint.

Strategy:
  1. Fetch the user's top 5 artists (requires user-top-read scope).
  2. Concurrently fetch up to 3 related artists per top artist.
  3. Concurrently fetch the top 3 tracks for each related artist.
  4. Deduplicate and return up to `limit` tracks.

Mood-based discovery uses Spotify search with genre qualifiers.
"""

import asyncio

from fastapi import APIRouter, Depends, HTTPException, Query

from dependencies import get_spotify_client
from spotify_client import SpotifyClient

router = APIRouter()

_MOOD_QUERIES: dict[str, str] = {
    "happy": "genre:pop OR genre:funk OR genre:dance",
    "chill": "genre:ambient OR genre:acoustic OR genre:indie-pop",
    "energetic": "genre:edm OR genre:electronic OR genre:rock",
    "sad": "genre:blues OR genre:emo OR genre:indie",
    "focus": "genre:classical OR genre:ambient",
    "party": "genre:dance OR genre:hip-hop OR genre:pop",
}


@router.get("/top/{item_type}")
async def get_top_items(
    item_type: str,
    limit: int = Query(20, ge=1, le=50),
    time_range: str = Query(
        "medium_term",
        description="short_term (~4 weeks), medium_term (~6 months), long_term (all time)",
    ),
    spotify: SpotifyClient = Depends(get_spotify_client),
):
    if item_type not in ("tracks", "artists"):
        raise HTTPException(400, "item_type must be 'tracks' or 'artists'")
    if time_range not in ("short_term", "medium_term", "long_term"):
        raise HTTPException(400, "time_range must be short_term, medium_term, or long_term")
    return await spotify.get_top_items(item_type, limit=limit, time_range=time_range)


@router.get("/recommendations")
async def get_recommendations(
    limit: int = Query(20, ge=1, le=50),
    market: str = Query("US"),
    spotify: SpotifyClient = Depends(get_spotify_client),
):
    top_data = await spotify.get_top_items("artists", limit=5)
    top_artists: list[dict] = top_data.get("items", [])

    if not top_artists:
        return {
            "tracks": [],
            "message": "Listen to more music on Spotify to unlock personalised recommendations!",
        }

    seen_artist_ids = {a["id"] for a in top_artists}

    related_results = await asyncio.gather(
        *[spotify.get_related_artists(a["id"]) for a in top_artists],
        return_exceptions=True,
    )

    seed_artists: list[dict] = []
    for result in related_results:
        if isinstance(result, Exception):
            continue
        for artist in result.get("artists", [])[:3]:
            if artist["id"] not in seen_artist_ids:
                seen_artist_ids.add(artist["id"])
                seed_artists.append(artist)

    track_results = await asyncio.gather(
        *[spotify.get_artist_top_tracks(a["id"], market=market) for a in seed_artists[:12]],
        return_exceptions=True,
    )

    seen_track_ids: set[str] = set()
    tracks: list[dict] = []
    for result in track_results:
        if isinstance(result, Exception):
            continue
        for track in result.get("tracks", [])[:3]:
            if track["id"] not in seen_track_ids and len(tracks) < limit:
                seen_track_ids.add(track["id"])
                tracks.append(track)

    return {"tracks": tracks}


@router.get("/mood")
async def mood_discovery(
    mood: str = Query(..., description=f"One of: {', '.join(_MOOD_QUERIES)}"),
    limit: int = Query(20, ge=1, le=50),
    market: str = Query("US"),
    spotify: SpotifyClient = Depends(get_spotify_client),
):
    query = _MOOD_QUERIES.get(mood.lower())
    if not query:
        raise HTTPException(
            400,
            f"Unknown mood '{mood}'. Valid options: {', '.join(_MOOD_QUERIES)}",
        )
    results = await spotify.search(query, ["track"], limit=limit, market=market)
    return results.get("tracks", {"items": []})
