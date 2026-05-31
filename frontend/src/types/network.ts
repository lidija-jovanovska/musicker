/** A node in the artist similarity graph. */
export interface NetworkNode {
  id: string;
  name: string;
  image: string | null;
  genres: string[];
  popularity: number;
  /** True if the artist appears in the user's top-50 artists. */
  familiar: boolean;
  /** 0–1 score based on rank in top-50 (1 = #1 most listened). */
  familiarity_score: number;
  uri: string;
  external_url: string;
  /** True only for the starting artist. */
  is_seed: boolean;
  /** Graph depth: 0 = seed, 1 = directly related, 2 = second-degree */
  depth: number;

  // Injected by the frontend for image preloading
  _img?: HTMLImageElement;

  // Injected by react-force-graph during simulation
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  fx?: number | null;
  fy?: number | null;
}

/** An edge connecting two artists. After the simulation starts, source/target
 *  become object references rather than plain ID strings. */
export interface NetworkLink {
  source: string | NetworkNode;
  target: string | NetworkNode;
  /** Human-readable explanations for why these two artists are connected. */
  reasons: string[];
  shared_genres: string[];
  /** True when one artist appears in the other's Spotify related-artist list. */
  spotify_related: boolean;
  /** True when both artists appear on the same track. */
  collaboration: boolean;
  /** Number of distinct reason types (1 = one reason, 2 = both). */
  strength: number;
}

export interface NetworkGraph {
  nodes: NetworkNode[];
  links: NetworkLink[];
  seed_id: string;
}
