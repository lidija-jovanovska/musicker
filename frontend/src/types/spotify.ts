export interface SpotifyImage {
  url: string;
  width: number | null;
  height: number | null;
}

export interface SpotifyArtist {
  id: string;
  name: string;
  images?: SpotifyImage[];
  genres?: string[];
  popularity?: number;
  followers?: { total: number };
  uri: string;
  external_urls: { spotify: string };
}

export interface SpotifyAlbum {
  id: string;
  name: string;
  images: SpotifyImage[];
  artists: Pick<SpotifyArtist, "id" | "name" | "uri" | "external_urls">[];
  release_date: string;
  uri: string;
  external_urls: { spotify: string };
}

export interface SpotifyTrack {
  id: string;
  name: string;
  artists: Pick<SpotifyArtist, "id" | "name" | "uri" | "external_urls">[];
  album: SpotifyAlbum;
  duration_ms: number;
  popularity: number;
  uri: string;
  preview_url: string | null;
  external_urls: { spotify: string };
}

export interface SpotifyPlaylist {
  id: string;
  name: string;
  description: string | null;
  images: SpotifyImage[];
  owner: { id: string; display_name: string };
  tracks: { total: number };
  public: boolean | null;
  uri: string;
  external_urls: { spotify: string };
}

export interface SpotifyPlaylistItem {
  added_at: string;
  track: SpotifyTrack | null;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
  next: string | null;
  previous: string | null;
}
