import type { SpotifyTrack } from "../types/spotify";

interface TrackCardProps {
  track: SpotifyTrack;
  index?: number;
  onAddToPlaylist?: (track: SpotifyTrack) => void;
}

export default function TrackCard({ track, index, onAddToPlaylist }: TrackCardProps) {
  const image = track.album.images[0]?.url;
  const duration = formatDuration(track.duration_ms);
  const artistNames = track.artists.map((a) => a.name).join(", ");

  return (
    <div className="flex items-center gap-3 px-4 py-2 rounded-md hover:bg-spotify-gray group transition-colors">
      {index !== undefined && (
        <span className="w-5 text-right text-sm text-spotify-muted group-hover:hidden select-none">
          {index + 1}
        </span>
      )}

      {image ? (
        <img src={image} alt={track.album.name} className="w-10 h-10 rounded object-cover flex-shrink-0" />
      ) : (
        <div className="w-10 h-10 rounded bg-spotify-light-gray flex-shrink-0" />
      )}

      <div className="flex-1 min-w-0">
        <a
          href={track.external_urls.spotify}
          target="_blank"
          rel="noopener noreferrer"
          className="block truncate text-sm font-medium text-white hover:underline"
        >
          {track.name}
        </a>
        <p className="truncate text-xs text-spotify-muted">{artistNames}</p>
      </div>

      <span className="text-xs text-spotify-muted ml-auto pl-4 flex-shrink-0">{duration}</span>

      {onAddToPlaylist && (
        <button
          onClick={() => onAddToPlaylist(track)}
          aria-label="Add to playlist"
          className="ml-2 opacity-0 group-hover:opacity-100 transition-opacity text-spotify-muted hover:text-white"
        >
          <PlusIcon className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
    </svg>
  );
}
