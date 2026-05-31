"""
Rich artist detail endpoint.

All five sub-requests run concurrently so the response is fast even though
we're combining several Spotify API calls.

Returns
-------
- Full artist object (followers, popularity, genres, images)
- Artist's top 5 tracks (with preview URLs where available)
- Career timeline: album count per decade (albums only, no singles)
- User's relationship: rank in their top-50 artists (null if not present)
- User's own top tracks that are by this artist (up to 3)
"""

import asyncio
from collections import defaultdict

from fastapi import APIRouter, Depends

from dependencies import get_spotify_client
from spotify_client import SpotifyClient

router = APIRouter()


@router.get("/artists/{artist_id}/details")
async def get_artist_details(
    artist_id: str,
    spotify: SpotifyClient = Depends(get_spotify_client),
):
    artist, tracks_data, albums_data, user_tracks_data, user_artists_data = await asyncio.gather(
        spotify.get_artist(artist_id),
        spotify.get_artist_top_tracks(artist_id),
        spotify.get_artist_albums(artist_id, include_groups="album", limit=50),
        spotify.get_top_items("tracks", limit=50, time_range="medium_term"),
        spotify.get_top_items("artists", limit=50, time_range="medium_term"),
        return_exceptions=True,
    )

    # ── Top tracks ────────────────────────────────────────────────────────
    top_tracks = []
    if not isinstance(tracks_data, Exception):
        for t in tracks_data.get("tracks", [])[:5]:
            images = t.get("album", {}).get("images", [])
            top_tracks.append(
                {
                    "id": t["id"],
                    "name": t["name"],
                    "album_name": t.get("album", {}).get("name", ""),
                    "album_image": images[0]["url"] if images else None,
                    "duration_ms": t.get("duration_ms", 0),
                    "popularity": t.get("popularity", 0),
                    "preview_url": t.get("preview_url"),
                    "external_url": t.get("external_urls", {}).get("spotify", ""),
                }
            )

    # ── Career timeline: albums per decade ────────────────────────────────
    decade_counts: dict[str, int] = defaultdict(int)
    career_start: int | None = None
    career_end: int | None = None

    if not isinstance(albums_data, Exception):
        for album in albums_data.get("items", []):
            raw_date = album.get("release_date", "")
            if not raw_date:
                continue
            try:
                year = int(raw_date[:4])
            except ValueError:
                continue
            decade = (year // 10) * 10
            decade_counts[f"{decade}s"] += 1
            if career_start is None or year < career_start:
                career_start = year
            if career_end is None or year > career_end:
                career_end = year

    # Sort decades chronologically
    albums_timeline = dict(sorted(decade_counts.items()))

    # ── User relationship ─────────────────────────────────────────────────
    user_rank: int | None = None
    if not isinstance(user_artists_data, Exception):
        for rank, a in enumerate(user_artists_data.get("items", []), 1):
            if a["id"] == artist_id:
                user_rank = rank
                break

    user_top_tracks: list[dict] = []
    if not isinstance(user_tracks_data, Exception):
        for t in user_tracks_data.get("items", []):
            if any(a["id"] == artist_id for a in t.get("artists", [])):
                user_top_tracks.append(
                    {
                        "id": t["id"],
                        "name": t["name"],
                        "external_url": t.get("external_urls", {}).get("spotify", ""),
                    }
                )
                if len(user_top_tracks) >= 3:
                    break

    # ── Format response ───────────────────────────────────────────────────
    images = artist.get("images") or [] if not isinstance(artist, Exception) else []
    return {
        "id": artist_id,
        "name": artist.get("name", "") if not isinstance(artist, Exception) else "",
        "genres": artist.get("genres", [])[:8] if not isinstance(artist, Exception) else [],
        "popularity": artist.get("popularity", 0) if not isinstance(artist, Exception) else 0,
        "followers": artist.get("followers", {}).get("total", 0) if not isinstance(artist, Exception) else 0,
        "image": images[0]["url"] if images else None,
        "uri": artist.get("uri", "") if not isinstance(artist, Exception) else "",
        "external_url": artist.get("external_urls", {}).get("spotify", "") if not isinstance(artist, Exception) else "",
        "top_tracks": top_tracks,
        "albums_timeline": albums_timeline,
        "career_start": career_start,
        "career_end": career_end,
        "user_rank": user_rank,
        "user_top_tracks": user_top_tracks,
    }
