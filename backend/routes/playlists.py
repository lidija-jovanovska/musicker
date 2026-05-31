from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from dependencies import get_spotify_client
from spotify_client import SpotifyClient

router = APIRouter()


class CreatePlaylistBody(BaseModel):
    name: str
    public: bool = False
    description: str = ""


class AddTracksBody(BaseModel):
    uris: list[str]
    position: int | None = None


class RemoveTracksBody(BaseModel):
    uris: list[str]


@router.get("/playlists")
async def list_playlists(
    limit: int = Query(50, ge=1, le=50),
    offset: int = Query(0, ge=0),
    spotify: SpotifyClient = Depends(get_spotify_client),
):
    return await spotify.get_user_playlists(limit=limit, offset=offset)


@router.get("/playlists/{playlist_id}")
async def get_playlist(
    playlist_id: str,
    spotify: SpotifyClient = Depends(get_spotify_client),
):
    return await spotify.get_playlist(playlist_id)


@router.get("/playlists/{playlist_id}/items")
async def get_playlist_items(
    playlist_id: str,
    limit: int = Query(50, ge=1, le=50),
    offset: int = Query(0, ge=0),
    spotify: SpotifyClient = Depends(get_spotify_client),
):
    return await spotify.get_playlist_items(playlist_id, limit=limit, offset=offset)


@router.post("/playlists", status_code=201)
async def create_playlist(
    body: CreatePlaylistBody,
    spotify: SpotifyClient = Depends(get_spotify_client),
):
    user = await spotify.get_current_user()
    return await spotify.create_playlist(user["id"], body.name, body.public, body.description)


@router.post("/playlists/{playlist_id}/items")
async def add_tracks(
    playlist_id: str,
    body: AddTracksBody,
    spotify: SpotifyClient = Depends(get_spotify_client),
):
    if len(body.uris) > 100:
        raise HTTPException(400, "Cannot add more than 100 tracks at once")
    return await spotify.add_tracks_to_playlist(playlist_id, body.uris, body.position)


@router.delete("/playlists/{playlist_id}/items")
async def remove_tracks(
    playlist_id: str,
    body: RemoveTracksBody,
    spotify: SpotifyClient = Depends(get_spotify_client),
):
    return await spotify.remove_tracks_from_playlist(playlist_id, body.uris)
