import os

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.sessions import SessionMiddleware

from auth import router as auth_router
from routes.artists import router as artists_router
from routes.network import router as network_router
from routes.playlists import router as playlists_router
from routes.recommendations import router as recommendations_router
from routes.search import router as search_router

load_dotenv()

app = FastAPI(title="Spotify Recommender API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("FRONTEND_URL", "http://127.0.0.1:5173")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# SessionMiddleware stores tokens in a signed, httponly cookie.
# Set https_only=True in production (requires HTTPS).
app.add_middleware(
    SessionMiddleware,
    secret_key=os.getenv("SESSION_SECRET_KEY", "change-me-in-production"),
    https_only=False,
    same_site="lax",
    max_age=60 * 60 * 24,  # 1 day
)

app.include_router(auth_router, prefix="/auth", tags=["auth"])
app.include_router(search_router, prefix="/api", tags=["search"])
app.include_router(recommendations_router, prefix="/api", tags=["recommendations"])
app.include_router(playlists_router, prefix="/api", tags=["playlists"])
app.include_router(network_router, prefix="/api", tags=["network"])
app.include_router(artists_router, prefix="/api", tags=["artists"])


@app.get("/health", tags=["health"])
async def health():
    return {"status": "ok"}
