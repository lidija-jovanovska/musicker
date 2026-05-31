import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import api, { getErrorMessage } from "../api/client";
import TrackCard from "../components/TrackCard";
import type { SpotifyTrack } from "../types/spotify";

const MOODS = [
  { id: "happy", label: "Happy", emoji: "😄" },
  { id: "chill", label: "Chill", emoji: "😌" },
  { id: "energetic", label: "Energetic", emoji: "⚡" },
  { id: "sad", label: "Sad", emoji: "😢" },
  { id: "focus", label: "Focus", emoji: "🎯" },
  { id: "party", label: "Party", emoji: "🎉" },
] as const;

type MoodId = (typeof MOODS)[number]["id"];

interface RecommendationsResponse {
  tracks: SpotifyTrack[];
  message?: string;
}

interface MoodResponse {
  items: SpotifyTrack[];
}

export default function Recommendations() {
  const [activeMood, setActiveMood] = useState<MoodId | null>(null);

  const personalised = useQuery({
    queryKey: ["recommendations"],
    queryFn: async () => {
      const { data } = await api.get<RecommendationsResponse>("/api/recommendations?limit=20");
      return data;
    },
  });

  const moodTracks = useQuery({
    queryKey: ["mood", activeMood],
    queryFn: async () => {
      const { data } = await api.get<MoodResponse>(
        `/api/mood?mood=${activeMood}&limit=20`,
      );
      return data;
    },
    enabled: activeMood !== null,
  });

  return (
    <div className="space-y-12">
      {/* Personalised */}
      <section>
        <h1 className="text-2xl font-bold text-white mb-2">Based on your taste</h1>
        <p className="text-sm text-spotify-muted mb-6">
          Tracks from artists similar to the ones you listen to most.
        </p>

        {personalised.isLoading && <ListSkeleton count={10} />}

        {personalised.isError && (
          <ErrorBanner message={getErrorMessage(personalised.error)} />
        )}

        {personalised.data?.message && (
          <p className="text-sm text-spotify-muted bg-spotify-gray px-4 py-3 rounded-md">
            {personalised.data.message}
          </p>
        )}

        {personalised.data?.tracks?.length ? (
          <div className="space-y-1">
            {personalised.data.tracks.map((track, i) => (
              <TrackCard key={track.id} track={track} index={i} />
            ))}
          </div>
        ) : null}
      </section>

      {/* Mood */}
      <section>
        <h2 className="text-lg font-semibold text-white mb-2">Mood discovery</h2>
        <p className="text-sm text-spotify-muted mb-5">
          Pick a vibe and explore matching tracks from Spotify.
        </p>

        <div className="flex flex-wrap gap-2 mb-6">
          {MOODS.map((mood) => (
            <button
              key={mood.id}
              onClick={() => setActiveMood(activeMood === mood.id ? null : mood.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                activeMood === mood.id
                  ? "bg-spotify-green text-black"
                  : "bg-spotify-gray text-white hover:bg-spotify-light-gray"
              }`}
            >
              <span aria-hidden="true">{mood.emoji}</span>
              {mood.label}
            </button>
          ))}
        </div>

        {moodTracks.isLoading && <ListSkeleton count={10} />}
        {moodTracks.isError && <ErrorBanner message={getErrorMessage(moodTracks.error)} />}

        {moodTracks.data?.items?.length ? (
          <div className="space-y-1">
            {moodTracks.data.items.map((track, i) => (
              <TrackCard key={track.id} track={track} index={i} />
            ))}
          </div>
        ) : null}

        {!activeMood && (
          <p className="text-spotify-muted text-sm">Select a mood above to see tracks.</p>
        )}
      </section>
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

function ErrorBanner({ message }: { message: string }) {
  return (
    <p className="text-sm text-red-400 bg-red-900/20 px-4 py-3 rounded-md">{message}</p>
  );
}
