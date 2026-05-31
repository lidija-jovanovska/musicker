import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import api, { getErrorMessage } from "../api/client";
import ArtistCard from "../components/ArtistCard";
import TrackCard from "../components/TrackCard";
import type { PaginatedResponse, SpotifyArtist, SpotifyTrack } from "../types/spotify";

const TIME_RANGES = [
  { value: "short_term", label: "Last 4 weeks" },
  { value: "medium_term", label: "Last 6 months" },
  { value: "long_term", label: "All time" },
] as const;

type TimeRange = (typeof TIME_RANGES)[number]["value"];

export default function Home() {
  const [timeRange, setTimeRange] = useState<TimeRange>("medium_term");

  const topTracks = useQuery({
    queryKey: ["top-tracks", timeRange],
    queryFn: async () => {
      const { data } = await api.get<PaginatedResponse<SpotifyTrack>>(
        `/api/top/tracks?time_range=${timeRange}&limit=10`,
      );
      return data;
    },
  });

  const topArtists = useQuery({
    queryKey: ["top-artists", timeRange],
    queryFn: async () => {
      const { data } = await api.get<PaginatedResponse<SpotifyArtist>>(
        `/api/top/artists?time_range=${timeRange}&limit=6`,
      );
      return data;
    },
  });

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-bold text-white">Your Top Music</h1>
        <div className="flex gap-2">
          {TIME_RANGES.map((range) => (
            <button
              key={range.value}
              onClick={() => setTimeRange(range.value)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                timeRange === range.value
                  ? "bg-white text-black"
                  : "bg-spotify-gray text-spotify-muted hover:text-white"
              }`}
            >
              {range.label}
            </button>
          ))}
        </div>
      </div>

      {/* Top Artists */}
      <section className="mb-10">
        <h2 className="text-lg font-semibold text-white mb-4">Top Artists</h2>
        {topArtists.isLoading && <GridSkeleton count={6} />}
        {topArtists.isError && (
          <ErrorMessage message={getErrorMessage(topArtists.error)} />
        )}
        {topArtists.data && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
            {topArtists.data.items.map((artist) => (
              <ArtistCard key={artist.id} artist={artist} />
            ))}
          </div>
        )}
      </section>

      {/* Top Tracks */}
      <section>
        <h2 className="text-lg font-semibold text-white mb-4">Top Tracks</h2>
        {topTracks.isLoading && <ListSkeleton count={10} />}
        {topTracks.isError && (
          <ErrorMessage message={getErrorMessage(topTracks.error)} />
        )}
        {topTracks.data && (
          <div className="space-y-1">
            {topTracks.data.items.map((track, i) => (
              <TrackCard key={track.id} track={track} index={i} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function GridSkeleton({ count }: { count: number }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="animate-pulse">
          <div className="w-full aspect-square rounded-full bg-spotify-gray mb-4" />
          <div className="h-3 bg-spotify-gray rounded w-3/4 mx-auto" />
        </div>
      ))}
    </div>
  );
}

function ListSkeleton({ count }: { count: number }) {
  return (
    <div className="space-y-1">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-2 animate-pulse">
          <div className="w-10 h-10 rounded bg-spotify-gray flex-shrink-0" />
          <div className="flex-1">
            <div className="h-3 bg-spotify-gray rounded w-1/2 mb-2" />
            <div className="h-2.5 bg-spotify-gray rounded w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ErrorMessage({ message }: { message: string }) {
  return (
    <p className="text-sm text-red-400 bg-red-900/20 px-4 py-3 rounded-md">{message}</p>
  );
}
