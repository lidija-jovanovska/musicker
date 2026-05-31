import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { NavLink } from "react-router-dom";
import ForceGraph2D from "react-force-graph-2d";
import { forceCollide } from "d3-force-3d";
import api, { getErrorMessage } from "../api/client";
import { useAuth } from "../contexts/AuthContext";
import type { NetworkGraph, NetworkLink, NetworkNode } from "../types/network";
import type { PaginatedResponse, SpotifyArtist } from "../types/spotify";

// ─── Tokens ───────────────────────────────────────────────────────────────────
const GREEN = "#1DB954";
const GREEN_DIM = "#15803d";
const PURPLE = "#a855f7";
const BG = "#121212";

function nodeRadius(n: NetworkNode) {
  if (n.is_seed) return 24;
  if (n.familiar) return 16;
  return 11;
}
function nodeFill(n: NetworkNode) {
  if (n.is_seed) return "#1a3327";
  if (n.familiar) return "#1a2e1f";
  return "#282828";
}
function nodeBorder(n: NetworkNode) {
  if (n.is_seed) return GREEN;
  if (n.familiar) return GREEN_DIM;
  return "#636363";
}
function linkColour(l: NetworkLink) {
  if (l.collaboration) return PURPLE;
  if (l.spotify_related) return "#2d6a4f";
  return "#404040";
}
function linkWidth(l: NetworkLink) {
  return l.collaboration ? 2.5 : l.strength >= 2 ? 2 : 1;
}

function fmtFollowers(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(n);
}
function fmtMs(ms: number) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function preloadImages(nodes: NetworkNode[]) {
  nodes.forEach((n) => {
    if (n.image && !n._img) {
      const img = new Image();
      img.src = n.image;
      n._img = img;
    }
  });
}

// ─── Artist detail type ───────────────────────────────────────────────────────
interface ArtistDetails {
  id: string; name: string; genres: string[]; popularity: number;
  followers: number; image: string | null; uri: string; external_url: string;
  top_tracks: {
    id: string; name: string; album_name: string; album_image: string | null;
    duration_ms: number; popularity: number; preview_url: string | null; external_url: string;
  }[];
  albums_timeline: Record<string, number>;
  career_start: number | null; career_end: number | null;
  user_rank: number | null;
  user_top_tracks: { id: string; name: string; external_url: string }[];
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function ArtistNetwork() {
  const { logout } = useAuth();

  // ── Search ──────────────────────────────────────────────────────────────
  const [searchInput, setSearchInput] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [seedArtist, setSeedArtist] = useState<SpotifyArtist | null>(null);

  // ── Graph data ──────────────────────────────────────────────────────────
  const [nodes, setNodes] = useState<NetworkNode[]>([]);
  const [links, setLinks] = useState<NetworkLink[]>([]);
  // Use a ref for expanded IDs to avoid stale-closure bugs in the expand handler
  const expandedIdsRef = useRef<Set<string>>(new Set());
  const [expandedCount, setExpandedCount] = useState(0); // triggers re-render for UI
  const [expandingId, setExpandingId] = useState<string | null>(null);
  const [expandError, setExpandError] = useState<string | null>(null);

  // ── Panel ───────────────────────────────────────────────────────────────
  const [selectedNode, setSelectedNode] = useState<NetworkNode | null>(null);
  const [hoveredLink, setHoveredLink] = useState<NetworkLink | null>(null);

  // ── Canvas / force ──────────────────────────────────────────────────────
  const containerRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<any>(null);
  const [dims, setDims] = useState({ w: 900, h: 600 });
  const forcesApplied = useRef(false);
  const shouldFit = useRef(false);
  // Ref mirror of selectedNode so paintNode (a closure) always sees the
  // current value without needing to be recreated on every render.
  const selectedNodeRef = useRef<NetworkNode | null>(null);

  // ── Audio ───────────────────────────────────────────────────────────────
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingTrack, setPlayingTrack] = useState<string | null>(null);

  // Measure canvas container – runs on resize AND whenever the panel
  // opens/closes (which changes containerRef's flex-allocated width).
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => setDims({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // When the side-panel mounts/unmounts the canvas container changes width.
  // The ResizeObserver fires asynchronously, so for one frame the canvas can
  // be wider than its container and overflow onto the panel, blocking clicks.
  // Depend on the underlying states (not the derived panelVisible) to avoid
  // a temporal dead zone crash when panelVisible is declared later.
  useEffect(() => {
    requestAnimationFrame(() => {
      const el = containerRef.current;
      if (el) setDims({ w: el.clientWidth, h: el.clientHeight });
    });
  }, [selectedNode, hoveredLink]);

  // Network query
  const networkQuery = useQuery({
    queryKey: ["network", seedArtist?.id],
    queryFn: async () => {
      const { data } = await api.get<NetworkGraph>(`/api/network/${seedArtist!.id}`);
      preloadImages(data.nodes);
      return data;
    },
    enabled: seedArtist !== null,
  });

  // Load initial graph
  useEffect(() => {
    if (!networkQuery.data) return;
    const d = networkQuery.data;
    expandedIdsRef.current = new Set([d.seed_id]);
    setExpandedCount(1);
    forcesApplied.current = false;
    shouldFit.current = true;
    setNodes([...d.nodes]);
    setLinks([...d.links]);
    setSelectedNode(d.nodes.find((n) => n.is_seed) ?? null);
    setHoveredLink(null);
  }, [networkQuery.data]);

  // Apply forces whenever nodes changes (i.e., after load or expansion)
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg || nodes.length === 0) return;
    // Always (re-)apply because expansion calls d3ReheatSimulation
    fg.d3Force("charge")?.strength(-600).distanceMax(500);
    fg.d3Force("link")
      ?.distance((l: any) => {
        const s = l.source as NetworkNode;
        const t = l.target as NetworkNode;
        return s.is_seed || t.is_seed ? 150 : 110;
      })
      .strength(0.3);
    // Replace (or add) a real collision force keyed to actual painted radius
    fg.d3Force("collide",
      forceCollide().radius((n: any) => nodeRadius(n as NetworkNode) + 6).strength(0.9),
    );
    shouldFit.current = true;
    fg.d3ReheatSimulation();
  }, [nodes]);

  // Search query
  const searchQuery = useQuery({
    queryKey: ["net-search", searchInput],
    queryFn: async () => {
      const { data } = await api.get(
        `/api/search?q=${encodeURIComponent(searchInput)}&types=artist&limit=6`,
      );
      return (data as any).artists as PaginatedResponse<SpotifyArtist>;
    },
    enabled: searchInput.trim().length >= 2,
  });

  // Details query
  const detailsQuery = useQuery({
    queryKey: ["artist-details", selectedNode?.id],
    queryFn: async () => {
      const { data } = await api.get<ArtistDetails>(
        `/api/artists/${selectedNode!.id}/details`,
      );
      return data;
    },
    enabled: selectedNode !== null,
  });

  // Select an artist to seed the network
  function selectSeed(artist: SpotifyArtist) {
    setSeedArtist(artist);
    setSearchInput(artist.name);
    setSearchOpen(false);
    setSelectedNode(null);
    setHoveredLink(null);
    audioRef.current?.pause();
    setPlayingTrack(null);
  }

  // Expand the graph from a clicked node
  async function expandNode(node: NetworkNode) {
    const id = node.id;
    if (expandedIdsRef.current.has(id)) return;
    if (expandingId) return;
    setExpandingId(id);
    try {
      const { data } = await api.get<NetworkGraph>(`/api/network/${id}`);
      preloadImages(data.nodes);
      const ox = node.x ?? 0;
      const oy = node.y ?? 0;

      setNodes((prev) => {
        const existingIds = new Set(prev.map((n) => n.id));
        const newN = data.nodes.filter((n) => !existingIds.has(n.id));
        newN.forEach((n) => {
          n.x = ox + (Math.random() - 0.5) * 50;
          n.y = oy + (Math.random() - 0.5) * 50;
          n.is_seed = false; // only original seed is "seed"
        });
        return [...prev, ...newN];
      });

      setLinks((prev) => {
        const keyOf = (l: { source: string | NetworkNode; target: string | NetworkNode }) => {
          const s = typeof l.source === "string" ? l.source : l.source.id;
          const t = typeof l.target === "string" ? l.target : l.target.id;
          return [s, t].sort().join("--");
        };
        const existing = new Set(prev.map(keyOf));
        const newL = data.links.filter((l) => !existing.has(keyOf(l)));
        return [...prev, ...newL];
      });

      expandedIdsRef.current.add(id);
      setExpandedCount((c) => c + 1);
    } catch (err) {
      setExpandError(getErrorMessage(err));
      setTimeout(() => setExpandError(null), 4000);
    } finally {
      setExpandingId(null);
    }
  }

  function togglePreview(trackId: string, url: string) {
    if (playingTrack === trackId) {
      audioRef.current?.pause();
      setPlayingTrack(null);
    } else {
      audioRef.current?.pause();
      const a = new Audio(url);
      a.play().catch(() => {});
      a.onended = () => setPlayingTrack(null);
      audioRef.current = a;
      setPlayingTrack(trackId);
    }
  }

  // Keep the ref in sync on every render
  selectedNodeRef.current = selectedNode;

  // Canvas node renderer
  function paintNode(raw: object, ctx: CanvasRenderingContext2D, gs: number) {
    const n = raw as NetworkNode;
    const r = nodeRadius(n);
    const x = n.x ?? 0;
    const y = n.y ?? 0;
    const selected = selectedNodeRef.current?.id === n.id;

    if (selected) {
      ctx.beginPath(); ctx.arc(x, y, r + 7, 0, 2 * Math.PI);
      ctx.fillStyle = "rgba(29,185,84,0.18)"; ctx.fill();
    }
    if (n.is_seed) {
      ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 2 * Math.PI);
      ctx.fillStyle = "rgba(29,185,84,0.10)"; ctx.fill();
    }

    // Background
    ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fillStyle = nodeFill(n); ctx.fill();

    // Photo
    const img = n._img;
    if (img?.complete && img.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.clip();
      ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
      ctx.restore();
    }

    // Expanded dot
    if (expandedIdsRef.current.has(n.id) && !n.is_seed) {
      ctx.beginPath(); ctx.arc(x + r * 0.7, y - r * 0.7, 4 / gs, 0, 2 * Math.PI);
      ctx.fillStyle = GREEN; ctx.fill();
    }

    // Border
    ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.strokeStyle = selected ? "#fff" : nodeBorder(n);
    ctx.lineWidth = (n.is_seed || selected ? 3 : n.familiar ? 2 : 1.5) / gs;
    ctx.stroke();

    // Label
    const fs = Math.max(11 / gs, 2.5);
    ctx.font = `${n.is_seed || n.familiar ? "600 " : ""}${fs}px Inter,sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillStyle = n.is_seed ? "#fff" : n.familiar ? "#d1fae5" : "#9ca3af";
    ctx.fillText(n.name, x, y + r + 3 / gs, r * 3.5);
  }

  const graphData = useMemo(() => ({ nodes, links }), [nodes, links]);

  const resolveNode = (ref: string | NetworkNode): NetworkNode | undefined =>
    typeof ref === "string" ? nodes.find((n) => n.id === ref) : (ref as NetworkNode);

  const panelVisible = selectedNode !== null || hoveredLink !== null;

  return (
    <div style={{ display: "flex", height: "100vh", background: BG, overflow: "hidden" }}>
      {/* ── Sidebar nav ─────────────────────────────────────────────── */}
      <aside style={{ width: 200, background: "#000", display: "flex", flexDirection: "column", flexShrink: 0 }}>
        <div className="px-5 py-5">
          <SpotifyLogo />
        </div>
        <nav className="px-3 flex-1">
          {[
            { to: "/", label: "Home" }, { to: "/search", label: "Search" },
            { to: "/recommendations", label: "Discover" }, { to: "/network", label: "Network" },
            { to: "/playlists", label: "Playlists" },
          ].map(({ to, label }) => (
            <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) =>
              `flex items-center px-3 py-2.5 rounded-md text-sm font-medium transition-colors mb-0.5 ${isActive ? "text-white bg-spotify-gray" : "text-spotify-muted hover:text-white"}`}>
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="px-5 pb-5">
          <button onClick={logout} className="text-xs text-spotify-muted hover:text-white">Log out</button>
        </div>
      </aside>

      {/* ── Main area ────────────────────────────────────────────────── */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        {/* Top bar */}
        <div style={{ background: "#000", borderBottom: "1px solid #282828", padding: "10px 20px", display: "flex", alignItems: "center", gap: 16, flexShrink: 0 }}>
          <span className="text-white font-bold text-sm whitespace-nowrap">Artist Network</span>

          {/* Search */}
          <div style={{ position: "relative", flex: 1, maxWidth: 380 }}>
            <input
              type="search" value={searchInput}
              onChange={(e) => { setSearchInput(e.target.value); setSearchOpen(true); }}
              onFocus={() => setSearchOpen(true)}
              placeholder="Search for a starting artist…"
              className="w-full bg-spotify-gray text-white placeholder-spotify-muted rounded-full px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-spotify-green"
            />
            {searchOpen && searchInput.trim().length >= 2 && (
              <div className="absolute top-full mt-1 left-0 right-0 bg-spotify-dark border border-spotify-gray rounded-lg shadow-xl z-50 overflow-hidden">
                {searchQuery.isLoading && <p className="px-4 py-3 text-sm text-spotify-muted">Searching…</p>}
                {searchQuery.data?.items.map((a) => (
                  <button key={a.id} onMouseDown={() => selectSeed(a)}
                    className="w-full flex items-center gap-3 px-4 py-2 hover:bg-spotify-gray text-left transition-colors">
                    {a.images?.[0]?.url
                      ? <img src={a.images[0].url} alt={a.name} className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
                      : <div className="w-8 h-8 rounded-full bg-spotify-gray flex-shrink-0" />}
                    <div className="min-w-0">
                      <p className="text-sm text-white truncate">{a.name}</p>
                      {a.genres?.[0] && <p className="text-xs text-spotify-muted capitalize truncate">{a.genres[0]}</p>}
                    </div>
                  </button>
                ))}
                {searchQuery.data?.items.length === 0 && <p className="px-4 py-3 text-sm text-spotify-muted">No results.</p>}
              </div>
            )}
          </div>

          {nodes.length > 0 && (
            <span className="text-xs text-spotify-muted hidden md:block">
              {nodes.length} artists · {links.length} connections
            </span>
          )}

          <div className="hidden lg:flex items-center gap-4 text-xs text-spotify-muted ml-auto">
            <span className="flex items-center gap-1.5"><span style={{ width: 10, height: 10, borderRadius: "50%", border: `2px solid ${GREEN}`, display: "inline-block" }} /> You listen to</span>
            <span className="flex items-center gap-1.5"><span style={{ width: 10, height: 10, borderRadius: "50%", border: "2px solid #636363", display: "inline-block" }} /> Discovery</span>
            <span className="flex items-center gap-1.5"><span style={{ width: 20, height: 2, background: GREEN_DIM, display: "inline-block" }} /> Related</span>
            <span className="flex items-center gap-1.5"><span style={{ width: 20, height: 2, background: PURPLE, display: "inline-block" }} /> Collaborated</span>
          </div>
        </div>

        {/* Graph row */}
        <div style={{ flex: 1, display: "flex", overflow: "hidden" }} onClick={() => setSearchOpen(false)}>
          {/* Canvas */}
          <div ref={containerRef} style={{ flex: 1, position: "relative", background: BG, overflow: "hidden" }}>
            {!seedArtist && (
              <div className="absolute inset-0 flex items-center justify-center text-center px-8">
                <div>
                  <p className="text-spotify-muted text-sm max-w-xs">Search for any artist above to explore their similarity network.</p>
                  <p className="text-xs text-spotify-muted/60 mt-2">Click a node to see full details, then use "Expand" to grow the network.</p>
                </div>
              </div>
            )}
            {networkQuery.isLoading && (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="text-center">
                  <div className="w-10 h-10 border-4 border-spotify-gray border-t-spotify-green rounded-full animate-spin mx-auto mb-3" />
                  <p className="text-spotify-muted text-sm">Building network…</p>
                </div>
              </div>
            )}
            {networkQuery.isError && (
              <div className="absolute inset-0 flex items-center justify-center">
                <p className="text-sm text-red-400 bg-red-900/20 px-4 py-3 rounded-md">{getErrorMessage(networkQuery.error)}</p>
              </div>
            )}
            {nodes.length > 0 && !networkQuery.isLoading && (
              <ForceGraph2D
                ref={fgRef}
                width={dims.w}
                height={dims.h}
                graphData={graphData}
                nodeId="id"
                backgroundColor={BG}
                nodeCanvasObject={paintNode}
                nodeCanvasObjectMode={() => "replace"}
                // Hit radius = cbrt(nodeVal) * nodeRelSize; we want hit radius = visual radius r
                // so nodeVal = (r / nodeRelSize)^3
                nodeVal={(n) => { const r = nodeRadius(n as NetworkNode); return Math.pow(r / 6, 3); }}
                nodeRelSize={6}
                nodeLabel=""
                linkColor={(l) => linkColour(l as NetworkLink)}
                linkWidth={(l) => linkWidth(l as NetworkLink)}
                linkDirectionalParticles={(l) => ((l as NetworkLink).spotify_related ? 3 : 0)}
                linkDirectionalParticleSpeed={0.003}
                linkDirectionalParticleWidth={2}
                linkDirectionalParticleColor={() => GREEN}
                onNodeClick={(raw) => {
                  const n = raw as NetworkNode;
                  setSelectedNode((prev) => (prev?.id === n.id ? null : n));
                  setHoveredLink(null);
                }}
                onNodeHover={() => {}}
                onLinkHover={(raw) => {
                  setHoveredLink(raw ? (raw as NetworkLink) : null);
                }}
                onEngineStop={() => {
                  if (shouldFit.current) {
                    shouldFit.current = false;
                    fgRef.current?.zoomToFit(600, 80);
                  }
                }}
                cooldownTicks={200}
                d3AlphaDecay={0.015}
                d3VelocityDecay={0.25}
              />
            )}
            {expandingId && (
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-black/80 text-spotify-green text-xs px-3 py-1.5 rounded-full flex items-center gap-2">
                <div className="w-3 h-3 border-2 border-spotify-green border-t-transparent rounded-full animate-spin" />
                Expanding network…
              </div>
            )}
            {expandError && (
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-red-900/90 text-red-200 text-xs px-3 py-1.5 rounded-full">
                {expandError}
              </div>
            )}
          </div>

          {/* Side panel */}
          {panelVisible && (
            <aside style={{ width: 300, background: "#181818", borderLeft: "1px solid #282828", display: "flex", flexDirection: "column", overflow: "hidden" }}>
              {selectedNode && (
                <ArtistPanel
                  node={selectedNode}
                  details={detailsQuery.data}
                  isLoading={detailsQuery.isLoading}
                  isExpanded={expandedIdsRef.current.has(selectedNode.id)}
                  expandedCount={expandedCount}
                  isExpanding={expandingId === selectedNode.id}
                  playingTrack={playingTrack}
                  onTogglePreview={togglePreview}
                  onExpand={() => expandNode(selectedNode)}
                  onClose={() => setSelectedNode(null)}
                />
              )}
              {!selectedNode && hoveredLink && (
                <div className="p-5 overflow-y-auto">
                  <LinkPanel link={hoveredLink} resolveNode={resolveNode} />
                </div>
              )}
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Artist panel ─────────────────────────────────────────────────────────────
function ArtistPanel({
  node, details, isLoading, isExpanded, expandedCount: _ec,
  isExpanding, playingTrack, onTogglePreview, onExpand, onClose,
}: {
  node: NetworkNode; details?: ArtistDetails; isLoading: boolean;
  isExpanded: boolean; expandedCount: number; isExpanding: boolean;
  playingTrack: string | null;
  onTogglePreview: (id: string, url: string) => void;
  onExpand: () => void; onClose: () => void;
}) {
  const maxDec = details ? Math.max(...Object.values(details.albums_timeline), 1) : 1;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div className="flex items-center justify-between px-4 pt-4 pb-2 flex-shrink-0">
        <span className="text-xs text-spotify-muted uppercase tracking-wide">Artist info</span>
        <button onClick={onClose} className="text-spotify-muted hover:text-white p-1">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div className="overflow-y-auto flex-1 px-4 pb-4 space-y-4">
        {/* Photo + name */}
        <div>
          {node.image
            ? <img src={node.image} alt={node.name} className="w-full aspect-square rounded-lg object-cover shadow-lg mb-3" />
            : <div className="w-full aspect-square rounded-lg bg-spotify-gray mb-3" />}
          <h2 className="text-white font-bold text-base mb-2">{node.name}</h2>
          <div className="flex flex-wrap gap-1.5">
            {node.is_seed && <Badge g="green">Starting artist</Badge>}
            {node.familiar && !node.is_seed && <Badge g="green">You listen to this</Badge>}
            {!node.familiar && <Badge g="gray">New discovery</Badge>}
          </div>
        </div>

        {isLoading && (
          <div className="space-y-2 animate-pulse">
            {[1, 2, 3].map((i) => <div key={i} className="h-3 bg-spotify-gray rounded w-3/4" />)}
          </div>
        )}

        {details && <>
          {/* Stats */}
          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-spotify-muted">Followers</span>
              <span className="text-white font-medium">{fmtFollowers(details.followers)}</span>
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-spotify-muted">Popularity</span>
                <span className="text-white font-medium">{details.popularity}/100</span>
              </div>
              <div className="w-full bg-spotify-gray rounded-full h-1.5">
                <div className="bg-spotify-green h-1.5 rounded-full" style={{ width: `${details.popularity}%` }} />
              </div>
            </div>
          </div>

          {/* Your connection */}
          {(details.user_rank || details.user_top_tracks.length > 0) && (
            <Sec title="Your connection">
              {details.user_rank && <p className="text-xs text-white">#{details.user_rank} in your top artists</p>}
              {details.user_top_tracks.map((t) => (
                <a key={t.id} href={t.external_url} target="_blank" rel="noopener noreferrer"
                  className="block text-xs text-spotify-green hover:underline truncate">♪ {t.name}</a>
              ))}
            </Sec>
          )}

          {/* Genres */}
          {details.genres.length > 0 && (
            <Sec title="Genres">
              <div className="flex flex-wrap gap-1.5">
                {details.genres.map((g) => <span key={g} className="text-xs bg-spotify-gray text-spotify-muted px-2 py-0.5 rounded-full capitalize">{g}</span>)}
              </div>
            </Sec>
          )}

          {/* Top tracks */}
          {details.top_tracks.length > 0 && (
            <Sec title="Top tracks">
              <div className="space-y-2">
                {details.top_tracks.map((t, i) => (
                  <div key={t.id} className="flex items-center gap-2 group">
                    <span className="text-xs text-spotify-muted w-4 text-right flex-shrink-0">{i + 1}</span>
                    {t.album_image
                      ? <img src={t.album_image} alt={t.album_name} className="w-8 h-8 rounded object-cover flex-shrink-0" />
                      : <div className="w-8 h-8 rounded bg-spotify-gray flex-shrink-0" />}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-white truncate">{t.name}</p>
                      <p className="text-xs text-spotify-muted truncate">{t.album_name}</p>
                    </div>
                    {t.preview_url ? (
                      <button onClick={() => onTogglePreview(t.id, t.preview_url!)}
                        className="text-spotify-muted hover:text-spotify-green transition-colors p-0.5 flex-shrink-0">
                        {playingTrack === t.id
                          ? <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M6 4h4v16H6zm8 0h4v16h-4z" /></svg>
                          : <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>}
                      </button>
                    ) : (
                      <span className="text-xs text-spotify-muted flex-shrink-0 hidden group-hover:block">{fmtMs(t.duration_ms)}</span>
                    )}
                  </div>
                ))}
              </div>
            </Sec>
          )}

          {/* Career */}
          {Object.keys(details.albums_timeline).length > 0 && (
            <Sec title={`Career${details.career_start ? ` · ${details.career_start}–${details.career_end ?? "present"}` : ""}`}>
              <div className="space-y-1.5">
                {Object.entries(details.albums_timeline).map(([dec, cnt]) => (
                  <div key={dec} className="flex items-center gap-2 text-xs">
                    <span className="text-spotify-muted w-12 flex-shrink-0">{dec}</span>
                    <div className="flex-1 bg-spotify-gray rounded-full h-1.5">
                      <div className="bg-spotify-green/70 h-1.5 rounded-full" style={{ width: `${(cnt / maxDec) * 100}%` }} />
                    </div>
                    <span className="text-spotify-muted w-4 text-right">{cnt}</span>
                  </div>
                ))}
              </div>
            </Sec>
          )}
        </>}

        {/* Actions */}
        <div className="space-y-2 pt-1">
          {!isExpanded ? (
            <button onClick={onExpand} disabled={isExpanding}
              className="w-full flex items-center justify-center gap-2 bg-spotify-green hover:bg-spotify-green-hover disabled:opacity-60 text-black text-xs font-semibold py-2 rounded-full transition-colors">
              {isExpanding ? (
                <><div className="w-3 h-3 border-2 border-black border-t-transparent rounded-full animate-spin" />Expanding…</>
              ) : (
                <><svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>Expand network from here</>
              )}
            </button>
          ) : (
            <div className="w-full flex items-center justify-center gap-1.5 text-xs text-spotify-muted py-2">
              <svg className="w-3.5 h-3.5 text-spotify-green" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" /></svg>
              Already expanded
            </div>
          )}
          {node.external_url && (
            <a href={node.external_url} target="_blank" rel="noopener noreferrer"
              className="w-full flex items-center justify-center gap-1.5 text-xs text-spotify-muted hover:text-white border border-spotify-gray hover:border-white rounded-full py-2 transition-colors">
              <SpotifyIcon className="w-3.5 h-3.5" />Open on Spotify
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Link panel ───────────────────────────────────────────────────────────────
function LinkPanel({ link, resolveNode }: {
  link: NetworkLink;
  resolveNode: (r: string | NetworkNode) => NetworkNode | undefined;
}) {
  const src = resolveNode(link.source);
  const tgt = resolveNode(link.target);
  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        {[src, tgt].map((n, i) => n ? (
          <div key={i} className="flex-1 text-center min-w-0">
            {n.image
              ? <img src={n.image} alt={n.name} className="w-12 h-12 rounded-full object-cover mx-auto mb-1" />
              : <div className="w-12 h-12 rounded-full bg-spotify-gray mx-auto mb-1" />}
            <p className="text-xs text-white truncate px-1">{n.name}</p>
          </div>
        ) : null)}
      </div>
      {link.collaboration && <Badge g="purple" className="mb-3">Collaborated on a track</Badge>}
      <p className="text-xs font-medium text-white mb-2">Why they're connected</p>
      <ul className="space-y-2 mb-3">
        {link.reasons.map((r, i) => (
          <li key={i} className="flex items-start gap-2 text-xs text-spotify-muted">
            <span className="text-spotify-green mt-0.5 flex-shrink-0">•</span><span>{r}</span>
          </li>
        ))}
      </ul>
      {link.shared_genres.length > 0 && (
        <>
          <p className="text-xs text-spotify-muted mb-1.5">Shared genres</p>
          <div className="flex flex-wrap gap-1.5">
            {link.shared_genres.map((g) => <span key={g} className="text-xs bg-spotify-gray text-spotify-muted px-2 py-0.5 rounded-full capitalize">{g}</span>)}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Tiny helpers ─────────────────────────────────────────────────────────────
function Sec({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs font-medium text-spotify-muted mb-2 uppercase tracking-wide">{title}</p>
      {children}
    </div>
  );
}
function Badge({ g, children, className = "" }: { g: "green" | "gray" | "purple"; children: React.ReactNode; className?: string }) {
  const cls = { green: "bg-green-900 text-green-300", gray: "bg-spotify-gray text-spotify-muted", purple: "bg-purple-900 text-purple-300" }[g];
  return <span className={`inline-block text-xs px-2 py-0.5 rounded-full ${cls} ${className}`}>{children}</span>;
}
function SpotifyLogo() {
  return (
    <div className="flex items-center gap-2">
      <SpotifyIcon className="w-8 h-8 fill-spotify-green" />
      <span className="font-bold text-white text-sm">Recommender</span>
    </div>
  );
}
function SpotifyIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
    </svg>
  );
}

