import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import api, { getErrorMessage } from "../api/client";
import ArtistCard from "../components/ArtistCard";
import TrackCard from "../components/TrackCard";
import type { PaginatedResponse, SpotifyArtist, SpotifyTrack } from "../types/spotify";

interface SearchResponse {
  tracks?: PaginatedResponse<SpotifyTrack>;
  artists?: PaginatedResponse<SpotifyArtist>;
}

export default function Search() {
  const [inputValue, setInputValue] = useState("");
  const [query, setQuery] = useState("");

  const results = useQuery({
    queryKey: ["search", query],
    queryFn: async () => {
      const { data } = await api.get<SearchResponse>(
        `/api/search?q=${encodeURIComponent(query)}&types=track,artist&limit=12`,
      );
      return data;
    },
    enabled: query.length > 0,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (trimmed) setQuery(trimmed);
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-white mb-6">Search</h1>

      <form onSubmit={handleSubmit} className="relative mb-8">
        <input
          type="search"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          placeholder="Search for songs, artists, albums…"
          className="w-full bg-spotify-gray text-white placeholder-spotify-muted rounded-full px-5 py-3 pr-12 text-sm focus:outline-none focus:ring-2 focus:ring-spotify-green"
          aria-label="Search"
        />
        <button
          type="submit"
          className="absolute right-4 top-1/2 -translate-y-1/2 text-spotify-muted hover:text-white transition-colors"
          aria-label="Search"
        >
          <SearchIcon className="w-4 h-4" />
        </button>
      </form>

      {results.isLoading && (
        <p className="text-spotify-muted text-sm">Searching…</p>
      )}

      {results.isError && (
        <p className="text-sm text-red-400 bg-red-900/20 px-4 py-3 rounded-md">
          {getErrorMessage(results.error)}
        </p>
      )}

      {results.data && (
        <div className="space-y-10">
          {results.data.artists?.items?.length ? (
            <section>
              <h2 className="text-lg font-semibold text-white mb-4">Artists</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
                {results.data.artists.items.map((artist) => (
                  <ArtistCard key={artist.id} artist={artist} />
                ))}
              </div>
            </section>
          ) : null}

          {results.data.tracks?.items?.length ? (
            <section>
              <h2 className="text-lg font-semibold text-white mb-4">Tracks</h2>
              <div className="space-y-1">
                {results.data.tracks.items.map((track, i) => (
                  <TrackCard key={track.id} track={track} index={i} />
                ))}
              </div>
            </section>
          ) : null}

          {!results.data.tracks?.items?.length && !results.data.artists?.items?.length && (
            <p className="text-spotify-muted text-sm">No results found for "{query}".</p>
          )}
        </div>
      )}

      {!query && (
        <p className="text-spotify-muted text-sm">
          Type a song, artist, or album name to get started.
        </p>
      )}
    </div>
  );
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
    </svg>
  );
}
