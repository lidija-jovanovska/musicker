import type { SpotifyArtist } from "../types/spotify";

interface ArtistCardProps {
  artist: SpotifyArtist;
}

export default function ArtistCard({ artist }: ArtistCardProps) {
  const image = artist.images?.[0]?.url;
  const topGenre = artist.genres?.[0];

  return (
    <a
      href={artist.external_urls.spotify}
      target="_blank"
      rel="noopener noreferrer"
      className="block p-4 bg-spotify-gray hover:bg-spotify-light-gray rounded-lg transition-colors group"
    >
      {image ? (
        <img
          src={image}
          alt={artist.name}
          className="w-full aspect-square rounded-full object-cover mb-4 shadow-lg"
        />
      ) : (
        <div className="w-full aspect-square rounded-full bg-spotify-light-gray mb-4 flex items-center justify-center">
          <MicIcon className="w-12 h-12 text-spotify-muted" />
        </div>
      )}
      <p className="font-semibold text-sm text-white truncate">{artist.name}</p>
      {topGenre && (
        <p className="text-xs text-spotify-muted mt-1 truncate capitalize">{topGenre}</p>
      )}
    </a>
  );
}

function MicIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z" />
    </svg>
  );
}
