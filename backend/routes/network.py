"""
Artist similarity network endpoint.

Graph construction
------------------
Depth 0 : seed artist
Depth 1 : up to 10 artists — sourced from (tried in order):
            1. Spotify /related-artists  (deprecated late 2024; may return empty)
            2. Genre-search fallback     (searches seed's TOP-2 genres, filters
               results to only keep artists that share ≥1 genre with the seed,
               and that sit within ±40 popularity points of the seed)
Depth 2 : artists that appear in 2+ depth-1 related lists OR are in
          the user's top-50 (familiar artists are always included)
Extras  : up to 15 user top-50 artists that share ≥1 genre with ANY node
          already in the graph (not just the seed)
Collabs : artists found alongside the seed on its own top tracks

Edge reasons (at least one required)
------------
  • "Featured on the same track"
  • "Spotify listeners enjoy both"
  • "Discovered via similar genre: …"
  • "Shared genres: X, Y, …"
"""

import asyncio
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException

from dependencies import get_spotify_client
from spotify_client import SpotifyClient

router = APIRouter()


def _genre_overlap(a1: dict, a2: dict) -> list[str]:
    return list(set(a1.get("genres", [])) & set(a2.get("genres", [])))


@router.get("/network/{artist_id}")
async def get_artist_network(
    artist_id: str,
    spotify: SpotifyClient = Depends(get_spotify_client),
):
    # ── 1. Initial parallel fetches ───────────────────────────────────────
    seed, top_data, tracks_data, appears_data = await asyncio.gather(
        spotify.get_artist(artist_id),
        spotify.get_top_items("artists", limit=50),
        spotify.get_artist_top_tracks(artist_id),
        # Albums the artist appears on as a featured artist — good collaborator source
        spotify.get_artist_albums(artist_id, include_groups="appears_on", limit=20),
        return_exceptions=True,
    )

    if isinstance(seed, Exception):
        raise HTTPException(404, f"Artist not found: {artist_id}")

    top_ranks: dict[str, int] = {}
    top_artists_list: list[dict] = []
    if not isinstance(top_data, Exception):
        for rank, a in enumerate(top_data.get("items", []), 1):
            top_ranks[a["id"]] = rank
            top_artists_list.append(a)

    # Artists on the seed's own top tracks
    collaborator_ids: set[str] = set()
    if not isinstance(tracks_data, Exception):
        for track in tracks_data.get("tracks", []):
            for art in track.get("artists", []):
                if art["id"] != artist_id:
                    collaborator_ids.add(art["id"])

    # Primary artists on albums where our seed is a featured/guest artist
    appears_collab_ids: set[str] = set()
    if not isinstance(appears_data, Exception):
        for album in appears_data.get("items", []):
            for art in album.get("artists", []):
                if art["id"] != artist_id:
                    appears_collab_ids.add(art["id"])

    seed_genres: set[str] = set(seed.get("genres", []))
    seed_popularity: int = seed.get("popularity", 50)

    # ── 2. Depth-1: try related-artists, fall back to filtered genre search ──
    depth1: list[dict] = []
    used_related = False

    try:
        rel = await spotify.get_related_artists(artist_id)
        candidates = rel.get("artists", [])[:10]
        if candidates:
            depth1 = candidates
            used_related = True
    except Exception:
        pass

    if not depth1 and seed_genres:
        # Quote multi-word genres so Spotify's search treats them as a phrase
        # (e.g. genre:"quiet storm" not genre:quiet storm which splits into two tokens)
        # Use the 3 most specific genres (longer name ≈ more specific in Spotify's taxonomy)
        sorted_genres = sorted(seed_genres, key=len, reverse=True)[:3]
        genre_results = await asyncio.gather(
            *[spotify.search(f'genre:"{g}"', ["artist"], limit=10) for g in sorted_genres],
            return_exceptions=True,
        )
        seen: set[str] = {artist_id}
        for result in genre_results:
            if isinstance(result, Exception):
                continue
            for a in result.get("artists", {}).get("items", []):
                if a["id"] in seen:
                    continue
                # Popularity filter only — genre overlap was too strict for
                # mainstream artists whose results span many sub-genres
                if abs(a.get("popularity", 0) - seed_popularity) > 55:
                    continue
                seen.add(a["id"])
                depth1.append(a)
                if len(depth1) >= 10:
                    break

    # ── 2b. Top-up from appears_on collaborators when depth-1 is thin ────
    # For artists like Michael Jackson with broad/mainstream genres the genre
    # search may still return few results; use featured-on albums as a fallback.
    if len(depth1) < 5 and appears_collab_ids:
        existing_ids = {a["id"] for a in depth1} | {artist_id}
        new_ids = [cid for cid in appears_collab_ids if cid not in existing_ids][:8]
        if new_ids:
            collab_artist_results = await asyncio.gather(
                *[spotify.get_artist(cid) for cid in new_ids],
                return_exceptions=True,
            )
            for r in collab_artist_results:
                if not isinstance(r, Exception) and len(depth1) < 10:
                    depth1.append(r)

    # ── 2c. Last resort: user's own top artists that share genres ─────────
    # Ensures the graph is never completely empty even for artists with
    # no discoverable neighbours via the API.
    if len(depth1) < 3:
        seen_ids = {a["id"] for a in depth1} | {artist_id}
        for ta in top_artists_list:
            if ta["id"] in seen_ids:
                continue
            if set(ta.get("genres", [])) & seed_genres:
                depth1.append(ta)
                seen_ids.add(ta["id"])
            if len(depth1) >= 8:
                break

    # ── 3. Depth-2 expansion ─────────────────────────────────────────────
    d2_results = (
        await asyncio.gather(
            *[spotify.get_related_artists(a["id"]) for a in depth1[:8]],
            return_exceptions=True,
        )
        if depth1
        else []
    )

    depth1_ids: set[str] = {a["id"] for a in depth1} | {artist_id}
    d2_mention_count: dict[str, int] = defaultdict(int)
    d2_artist_data: dict[str, dict] = {}
    d1_to_d2_map: dict[str, list[str]] = defaultdict(list)

    for i, result in enumerate(d2_results):
        if isinstance(result, Exception):
            continue
        d1_id = depth1[i]["id"]
        for candidate in result.get("artists", [])[:8]:
            cid = candidate["id"]
            if cid not in depth1_ids:
                d2_mention_count[cid] += 1
                d2_artist_data[cid] = candidate
                d1_to_d2_map[d1_id].append(cid)

    included_d2: set[str] = {
        aid
        for aid, count in d2_mention_count.items()
        if count >= 2 or aid in top_ranks
    }

    # ── 4. Assemble core graph ────────────────────────────────────────────
    all_artists: dict[str, dict] = {seed["id"]: seed}
    node_depth: dict[str, int] = {seed["id"]: 0}

    for a in depth1:
        all_artists[a["id"]] = a
        node_depth[a["id"]] = 1

    for aid in included_d2:
        all_artists[aid] = d2_artist_data[aid]
        node_depth[aid] = 2

    # ── 5. Familiar artist augmentation ──────────────────────────────────
    # Include top-50 artists that share ≥1 genre with ANY node already in the
    # graph (not just the seed) — this gives much better familiar coverage.
    graph_genre_pool: set[str] = set()
    for a in all_artists.values():
        graph_genre_pool.update(a.get("genres", []))

    familiar_extras: list[dict] = []
    for ta in top_artists_list:
        if ta["id"] in all_artists:
            continue
        if set(ta.get("genres", [])) & graph_genre_pool and len(familiar_extras) < 15:
            familiar_extras.append(ta)

    for a in familiar_extras:
        all_artists[a["id"]] = a
        node_depth[a["id"]] = 1  # treat as depth-1 for layout

    # ── 6. Fetch collaborator objects not yet in graph ────────────────────
    new_collab_ids = [cid for cid in collaborator_ids if cid not in all_artists][:4]
    if new_collab_ids:
        collab_results = await asyncio.gather(
            *[spotify.get_artist(cid) for cid in new_collab_ids],
            return_exceptions=True,
        )
        for r in collab_results:
            if not isinstance(r, Exception):
                all_artists[r["id"]] = r
                node_depth[r["id"]] = 1

    # ── 7. Build edges ─────────────────────────────────────────────────────
    edges: dict[frozenset, dict] = {}

    def upsert(
        a_id: str,
        b_id: str,
        *,
        related: bool = False,
        genres: list[str] | None = None,
        collaboration: bool = False,
        genre_source: str | None = None,
    ) -> None:
        key = frozenset({a_id, b_id})
        if key not in edges:
            edges[key] = {
                "spotify_related": False,
                "shared_genres": [],
                "collaboration": False,
                "genre_source": None,
            }
        if related:
            edges[key]["spotify_related"] = True
        if collaboration:
            edges[key]["collaboration"] = True
        if genres:
            merged = set(edges[key]["shared_genres"]) | set(genres)
            edges[key]["shared_genres"] = list(merged)
        if genre_source and not edges[key]["genre_source"]:
            edges[key]["genre_source"] = genre_source

    # Seed → depth-1
    for a in depth1:
        shared = _genre_overlap(seed, a)
        upsert(
            seed["id"],
            a["id"],
            related=used_related,
            genres=shared[:3] if shared else None,
            genre_source=shared[0] if (shared and not used_related) else None,
        )

    # Depth-1 → depth-2
    for d1_id, d2_ids in d1_to_d2_map.items():
        for d2_id in d2_ids:
            if d2_id in included_d2:
                upsert(d1_id, d2_id, related=True)

    # Seed → track collaborators + appears_on collaborators
    for cid in collaborator_ids | appears_collab_ids:
        if cid in all_artists:
            upsert(seed["id"], cid, collaboration=True)

    # Genre edges between every pair in the full graph
    node_list = list(all_artists.values())
    for i in range(len(node_list)):
        for j in range(i + 1, len(node_list)):
            a1, a2 = node_list[i], node_list[j]
            shared = _genre_overlap(a1, a2)
            if shared:
                upsert(a1["id"], a2["id"], genres=shared[:5])

    # ── 8. Format response ─────────────────────────────────────────────────
    nodes = []
    for aid, artist in all_artists.items():
        rank = top_ranks.get(aid)
        images = artist.get("images") or []
        nodes.append(
            {
                "id": aid,
                "name": artist["name"],
                "image": images[0]["url"] if images else None,
                "genres": artist.get("genres", [])[:6],
                "popularity": artist.get("popularity", 0),
                "familiar": rank is not None,
                "familiarity_score": round((51 - rank) / 50, 2) if rank else 0.0,
                "depth": node_depth.get(aid, 1),
                "uri": artist.get("uri", ""),
                "external_url": artist.get("external_urls", {}).get("spotify", ""),
                "is_seed": aid == artist_id,
            }
        )

    links = []
    for key, data in edges.items():
        ids = list(key)
        reasons: list[str] = []
        if data["collaboration"]:
            reasons.append("Featured on the same track")
        if data["spotify_related"]:
            reasons.append("Spotify listeners enjoy both artists")
        elif data["genre_source"]:
            reasons.append(f"Discovered via similar genre: {data['genre_source']}")
        if data["shared_genres"]:
            reasons.append("Shared genres: " + ", ".join(data["shared_genres"][:4]))
        if not reasons:
            continue
        links.append(
            {
                "source": ids[0],
                "target": ids[1],
                "reasons": reasons,
                "shared_genres": data["shared_genres"][:4],
                "spotify_related": data["spotify_related"],
                "collaboration": data["collaboration"],
                "strength": len(reasons),
            }
        )

    return {"nodes": nodes, "links": links, "seed_id": artist_id}
