import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api, { getErrorMessage } from "../api/client";
import PlaylistCard from "../components/PlaylistCard";
import TrackCard from "../components/TrackCard";
import type {
  PaginatedResponse,
  SpotifyPlaylist,
  SpotifyPlaylistItem,
} from "../types/spotify";

interface CreatePayload {
  name: string;
  public: boolean;
  description: string;
}

export default function Playlists() {
  const [selected, setSelected] = useState<SpotifyPlaylist | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<CreatePayload>({ name: "", public: false, description: "" });

  const queryClient = useQueryClient();

  const playlists = useQuery({
    queryKey: ["playlists"],
    queryFn: async () => {
      const { data } = await api.get<PaginatedResponse<SpotifyPlaylist>>("/api/playlists");
      return data;
    },
  });

  const playlistItems = useQuery({
    queryKey: ["playlist-items", selected?.id],
    queryFn: async () => {
      const { data } = await api.get<PaginatedResponse<SpotifyPlaylistItem>>(
        `/api/playlists/${selected!.id}/items`,
      );
      return data;
    },
    enabled: selected !== null,
  });

  const createMutation = useMutation({
    mutationFn: async (payload: CreatePayload) => {
      const { data } = await api.post<SpotifyPlaylist>("/api/playlists", payload);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["playlists"] });
      setShowCreate(false);
      setForm({ name: "", public: false, description: "" });
    },
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    createMutation.mutate(form);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          {selected && (
            <button
              onClick={() => setSelected(null)}
              className="text-spotify-muted hover:text-white transition-colors"
              aria-label="Back to playlists"
            >
              <BackIcon className="w-5 h-5" />
            </button>
          )}
          <h1 className="text-2xl font-bold text-white">
            {selected ? selected.name : "Your Playlists"}
          </h1>
        </div>
        {!selected && (
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="flex items-center gap-2 bg-spotify-green hover:bg-spotify-green-hover text-black font-semibold px-4 py-2 rounded-full text-sm transition-colors"
          >
            <PlusIcon className="w-4 h-4" />
            New playlist
          </button>
        )}
      </div>

      {/* Create form */}
      {showCreate && !selected && (
        <form
          onSubmit={handleCreate}
          className="bg-spotify-gray rounded-lg p-5 mb-6 space-y-3 max-w-md"
        >
          <h2 className="text-sm font-semibold text-white">Create playlist</h2>
          <input
            type="text"
            placeholder="Playlist name"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            className="w-full bg-spotify-black text-white placeholder-spotify-muted rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-spotify-green"
            required
          />
          <input
            type="text"
            placeholder="Description (optional)"
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            className="w-full bg-spotify-black text-white placeholder-spotify-muted rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-spotify-green"
          />
          <label className="flex items-center gap-2 text-sm text-spotify-muted cursor-pointer">
            <input
              type="checkbox"
              checked={form.public}
              onChange={(e) => setForm((f) => ({ ...f, public: e.target.checked }))}
              className="accent-spotify-green"
            />
            Make public
          </label>

          {createMutation.isError && (
            <p className="text-xs text-red-400">{getErrorMessage(createMutation.error)}</p>
          )}

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="bg-spotify-green hover:bg-spotify-green-hover text-black font-semibold px-4 py-1.5 rounded-full text-sm disabled:opacity-50 transition-colors"
            >
              {createMutation.isPending ? "Creating…" : "Create"}
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="text-spotify-muted hover:text-white px-4 py-1.5 text-sm transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Playlist grid */}
      {!selected && (
        <>
          {playlists.isLoading && <GridSkeleton count={8} />}
          {playlists.isError && (
            <p className="text-sm text-red-400 bg-red-900/20 px-4 py-3 rounded-md">
              {getErrorMessage(playlists.error)}
            </p>
          )}
          {playlists.data?.items?.length === 0 && (
            <p className="text-spotify-muted text-sm">You don't have any playlists yet.</p>
          )}
          {playlists.data && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {playlists.data.items.map((pl) => (
                <PlaylistCard key={pl.id} playlist={pl} onClick={() => setSelected(pl)} />
              ))}
            </div>
          )}
        </>
      )}

      {/* Playlist detail */}
      {selected && (
        <div>
          {playlistItems.isLoading && <ListSkeleton count={10} />}
          {playlistItems.isError && (
            <p className="text-sm text-red-400 bg-red-900/20 px-4 py-3 rounded-md">
              {getErrorMessage(playlistItems.error)}
            </p>
          )}
          {playlistItems.data?.items?.length === 0 && (
            <p className="text-spotify-muted text-sm">This playlist is empty.</p>
          )}
          {playlistItems.data && (
            <div className="space-y-1">
              {playlistItems.data.items
                .filter((item) => item.track !== null)
                .map((item, i) => (
                  <TrackCard key={`${item.track!.id}-${i}`} track={item.track!} index={i} />
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function GridSkeleton({ count }: { count: number }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="animate-pulse">
          <div className="w-full aspect-square rounded bg-spotify-gray mb-4" />
          <div className="h-3 bg-spotify-gray rounded w-3/4 mb-2" />
          <div className="h-2.5 bg-spotify-gray rounded w-1/2" />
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

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
    </svg>
  );
}

function BackIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
    </svg>
  );
}
