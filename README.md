# Spotify Recommender

A full-stack web app that surfaces personalised music recommendations, mood-based discovery, search, and playlist management — powered by the [Spotify Web API](https://developer.spotify.com/documentation/web-api).

## Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18 + TypeScript + Vite + Tailwind CSS |
| Backend | FastAPI (Python) + httpx |
| Auth | Spotify Authorization Code flow (server-side) |

## Features

- **Top tracks & artists** — your listening history across 3 time ranges
- **Personalised recommendations** — tracks sourced from artists related to your top artists (no deprecated `/recommendations` endpoint)
- **Mood discovery** — Happy, Chill, Energetic, Sad, Focus, Party
- **Search** — tracks and artists from the full Spotify catalogue
- **Playlist management** — browse, create, and inspect your playlists

## Prerequisites

- Python 3.11+
- Node.js 20+
- A [Spotify Developer](https://developer.spotify.com/dashboard) app with the redirect URI `http://127.0.0.1:8000/auth/callback` registered

## Setup

### 1. Spotify app

1. Go to [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) and create an app.
2. In the app settings, add `http://127.0.0.1:8000/auth/callback` as a **Redirect URI**.
3. Note your **Client ID** and **Client Secret**.

### 2. Backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt

cp .env.example .env
# Edit .env and fill in SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, and SESSION_SECRET_KEY

uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

The API will be available at `http://127.0.0.1:8000`.  
Interactive docs: `http://127.0.0.1:8000/docs`.

### 3. Frontend

```bash
cd frontend
npm install
npm run dev
```

The app will be available at `http://127.0.0.1:5173`.

## Project structure

```
spotify-recommender/
├── backend/
│   ├── main.py               # FastAPI app, CORS, session middleware
│   ├── auth.py               # OAuth login / callback / logout routes
│   ├── spotify_client.py     # API client with exponential backoff on 429s
│   ├── dependencies.py       # FastAPI dep that auto-refreshes access tokens
│   ├── routes/
│   │   ├── search.py         # GET /api/search
│   │   ├── recommendations.py # GET /api/top/:type, /api/recommendations, /api/mood
│   │   └── playlists.py      # CRUD /api/playlists
│   ├── requirements.txt
│   └── .env.example
└── frontend/
    ├── src/
    │   ├── App.tsx
    │   ├── contexts/AuthContext.tsx
    │   ├── api/client.ts
    │   ├── types/spotify.ts
    │   ├── components/        # Layout, TrackCard, ArtistCard, PlaylistCard
    │   └── pages/             # LandingPage, Home, Search, Recommendations, Playlists
    ├── package.json
    ├── vite.config.ts
    └── tailwind.config.js
```

## Security notes

- The **Client Secret** lives only on the backend — never in the browser.
- Tokens are stored in a **signed, httponly session cookie** (`itsdangerous`).
- The access token is **automatically refreshed** server-side before it expires.
- Redirect URIs use `http://127.0.0.1` (not `localhost`) per Spotify policy.
- Only the minimum required OAuth scopes are requested:
  - `user-top-read`
  - `playlist-read-private`
  - `playlist-modify-public`
  - `playlist-modify-private`

## Rate limiting

`SpotifyClient` implements **exponential backoff with jitter** on HTTP 429 responses, respecting Spotify's `Retry-After` header. It retries up to 5 times before surfacing an error to the user.

## Attribution

Music data is provided by [Spotify](https://spotify.com). This project is not affiliated with or endorsed by Spotify AB.
