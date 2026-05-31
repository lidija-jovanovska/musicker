import type { SpotifyPlaylist } from "../types/spotify";

interface PlaylistCardProps {
  playlist: SpotifyPlaylist;
  onClick?: () => void;
}

export default function PlaylistCard({ playlist, onClick }: PlaylistCardProps) {
  const image = playlist.images?.[0]?.url;

  return (
    <button
      onClick={onClick}
      className="w-full text-left p-4 bg-spotify-gray hover:bg-spotify-light-gray rounded-lg transition-colors group"
    >
      {image ? (
        <img
          src={image}
          alt={playlist.name}
          className="w-full aspect-square rounded object-cover mb-4 shadow-lg"
        />
      ) : (
        <div className="w-full aspect-square rounded bg-spotify-light-gray mb-4 flex items-center justify-center">
          <MusicNoteIcon className="w-12 h-12 text-spotify-muted" />
        </div>
      )}
      <p className="font-semibold text-sm text-white truncate">{playlist.name}</p>
      <p className="text-xs text-spotify-muted mt-1">
        {playlist.tracks.total} track{playlist.tracks.total !== 1 ? "s" : ""}
      </p>
    </button>
  );
}

function MusicNoteIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 9l10.5-3m0 6.553v3.75a2.25 2.25 0 01-1.632 2.163l-1.32.377a1.803 1.803 0 11-.99-3.467l2.31-.66a2.25 2.25 0 001.632-2.163zm0 0V2.25L9 5.25v10.303m0 0v3.75a2.25 2.25 0 01-1.632 2.163l-1.32.377a1.803 1.803 0 01-.99-3.467l2.31-.66A2.25 2.25 0 009 15.553z" />
    </svg>
  );
}
