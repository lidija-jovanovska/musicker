"""
Spotify Web API client with automatic retry on 429 (rate limit) responses.

Implements exponential backoff and honours the Retry-After header as required
by the Spotify Developer Terms of Service.
"""

import asyncio
import random

import httpx
from fastapi import HTTPException

SPOTIFY_API_BASE = "https://api.spotify.com/v1"
MAX_RETRIES = 5


class SpotifyClient:
    def __init__(self, access_token: str) -> None:
        self.access_token = access_token
        self._headers = {
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        }

    async def _make_request(self, method: str, url: str, **kwargs) -> dict:
        delay = 1.0
        async with httpx.AsyncClient(timeout=15.0) as client:
            for attempt in range(MAX_RETRIES):
                try:
                    response = await client.request(method, url, headers=self._headers, **kwargs)
                except httpx.RequestError as exc:
                    raise HTTPException(503, f"Network error contacting Spotify: {exc}") from exc

                if response.status_code == 429:
                    # Honour Retry-After; fall back to exponential backoff with jitter.
                    retry_after = float(response.headers.get("Retry-After", delay * (2 ** attempt)))
                    await asyncio.sleep(retry_after + random.uniform(0, 0.5))
                    delay = min(delay * 2, 60.0)
                    continue

                if response.status_code == 204:
                    return {}

                if not response.is_success:
                    try:
                        body = response.json()
                        message = body.get("error", {}).get("message", response.text)
                    except Exception:
                        message = response.text
                    raise HTTPException(response.status_code, detail=message)

                return response.json()

        raise HTTPException(429, "Spotify rate limit exceeded. Please try again later.")

    async def get(self, path: str, **kwargs) -> dict:
        return await self._make_request("GET", f"{SPOTIFY_API_BASE}{path}", **kwargs)

    async def post(self, path: str, **kwargs) -> dict:
        return await self._make_request("POST", f"{SPOTIFY_API_BASE}{path}", **kwargs)

    async def delete(self, path: str, **kwargs) -> dict:
        return await self._make_request("DELETE", f"{SPOTIFY_API_BASE}{path}", **kwargs)

    # ------------------------------------------------------------------ #
    # Users                                                                #
    # ------------------------------------------------------------------ #

    async def get_current_user(self) -> dict:
        return await self.get("/me")

    async def get_top_items(
        self,
        item_type: str,
        limit: int = 20,
        time_range: str = "medium_term",
    ) -> dict:
        return await self.get(
            f"/me/top/{item_type}",
            params={"limit": limit, "time_range": time_range},
        )

    # ------------------------------------------------------------------ #
    # Search                                                               #
    # ------------------------------------------------------------------ #

    async def search(
        self,
        query: str,
        types: list[str],
        limit: int = 20,
        market: str = "US",
    ) -> dict:
        return await self.get(
            "/search",
            params={"q": query, "type": ",".join(types), "limit": limit, "market": market},
        )

    # ------------------------------------------------------------------ #
    # Artists                                                              #
    # ------------------------------------------------------------------ #

    async def get_artist(self, artist_id: str) -> dict:
        return await self.get(f"/artists/{artist_id}")

    async def get_related_artists(self, artist_id: str) -> dict:
        return await self.get(f"/artists/{artist_id}/related-artists")

    async def get_artist_top_tracks(self, artist_id: str, market: str = "US") -> dict:
        return await self.get(f"/artists/{artist_id}/top-tracks", params={"market": market})

    # ------------------------------------------------------------------ #
    # Playlists                                                            #
    # ------------------------------------------------------------------ #

    async def get_artist_albums(
        self,
        artist_id: str,
        include_groups: str = "album",
        limit: int = 50,
        market: str = "US",
    ) -> dict:
        return await self.get(
            f"/artists/{artist_id}/albums",
            params={
                "include_groups": include_groups,
                "limit": limit,
                "market": market,
            },
        )

    async def get_user_playlists(self, limit: int = 50, offset: int = 0) -> dict:
        return await self.get("/me/playlists", params={"limit": limit, "offset": offset})

    async def get_playlist(self, playlist_id: str) -> dict:
        return await self.get(f"/playlists/{playlist_id}")

    async def get_playlist_items(self, playlist_id: str, limit: int = 50, offset: int = 0) -> dict:
        # Uses /items (not the deprecated /tracks endpoint)
        return await self.get(
            f"/playlists/{playlist_id}/items",
            params={"limit": limit, "offset": offset},
        )

    async def create_playlist(
        self,
        user_id: str,
        name: str,
        public: bool = False,
        description: str = "",
    ) -> dict:
        return await self.post(
            f"/users/{user_id}/playlists",
            json={"name": name, "public": public, "description": description},
        )

    async def add_tracks_to_playlist(
        self,
        playlist_id: str,
        uris: list[str],
        position: int | None = None,
    ) -> dict:
        body: dict = {"uris": uris}
        if position is not None:
            body["position"] = position
        # Uses /items (not the deprecated /tracks endpoint)
        return await self.post(f"/playlists/{playlist_id}/items", json=body)

    async def remove_tracks_from_playlist(self, playlist_id: str, uris: list[str]) -> dict:
        return await self.delete(
            f"/playlists/{playlist_id}/items",
            json={"tracks": [{"uri": uri} for uri in uris]},
        )
