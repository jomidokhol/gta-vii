import { Compass, Globe, Map as MapIcon, MapPin, Mountain, Navigation, Shuffle, Waves, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LANDMARK_REGIONS } from '../game/world';
import type { RegionBiomeProfile } from '../game/types';

export interface LocalMapData {
  heights: number[];
  waterLevel: number;
  grid: number;
  radius: number;
  playerX: number;
  playerZ: number;
  waterfallDx: number | null;
  waterfallDz: number | null;
}

interface GlobeAtlasProps {
  open: boolean;
  currentLat: number;
  currentLon: number;
  headingDeg: number;
  visitedIds: string[];
  hasWaterfall: boolean;
  getLocalMap: () => LocalMapData | null;
  onClose: () => void;
  onSelectRegion: (regionId: string) => void;
  onTravelCoords: (lat: number, lon: number) => void;
  onTeleportLocal: (dx: number, dz: number) => void;
  onTeleportWaterfall: () => void;
  onTeleportPeak: () => void;
  onResetSpawn: () => void;
}

const CONTINENTS: Array<Array<[number, number]>> = [
  // North America
  [[-168, 65], [-140, 70], [-95, 70], [-65, 60], [-55, 50], [-75, 35], [-82, 25], [-97, 22], [-86, 15], [-79, 9], [-92, 14], [-115, 28], [-125, 48], [-145, 60]],
  // Greenland
  [[-52, 60], [-20, 70], [-18, 82], [-58, 81], [-68, 72]],
  // Iceland
  [[-24, 64], [-18, 66.5], [-13.5, 65], [-17, 63.5]],
  // South America
  [[-78, 9], [-60, 8], [-35, -6], [-38, -16], [-54, -34], [-68, -54], [-74, -46], [-72, -18], [-81, -4]],
  // Europe
  [[-9, 36], [-9, 44], [2, 51], [10, 58], [28, 70], [42, 68], [40, 46], [28, 40], [18, 40], [8, 44], [-5, 36]],
  // Africa
  [[-16, 15], [-6, 35], [10, 37], [32, 31], [43, 12], [51, 12], [40, -10], [34, -26], [20, -35], [14, -22], [9, 4], [-12, 5]],
  // Asia
  [[28, 40], [40, 46], [42, 68], [75, 72], [118, 72], [168, 66], [156, 52], [135, 35], [122, 24], [108, 12], [100, 1], [95, 16], [78, 8], [66, 24], [48, 30], [36, 35]],
  // Japan
  [[130, 31], [136, 34], [141, 38], [145, 44], [140, 43], [134, 36]],
  // UK
  [[-6, 50], [1.5, 51], [0, 58], [-5, 58]],
  // Australia
  [[114, -22], [130, -12], [143, -12], [153, -26], [148, -38], [136, -34], [115, -34]],
  // New Zealand
  [[167, -46], [174, -41], [178, -37], [174, -36], [166, -44]],
  // Antarctica
  [[-180, -72], [-90, -70], [0, -72], [90, -70], [180, -72], [180, -88], [-180, -88]],
];

function project(
  lat: number,
  lon: number,
  rotLon: number,
  rotLat: number,
  radius: number,
): { x: number; y: number; visible: boolean; z: number } {
  const phi = (lat * Math.PI) / 180;
  const lam = ((lon - rotLon) * Math.PI) / 180;
  const phi0 = (rotLat * Math.PI) / 180;

  const x = Math.cos(phi) * Math.sin(lam);
  const y = Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * Math.cos(phi) * Math.cos(lam);
  const z = Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * Math.cos(phi) * Math.cos(lam);
  return { x: x * radius, y: -y * radius, visible: z > 0, z };
}

export function GlobeAtlas({
  open,
  currentLat,
  currentLon,
  headingDeg,
  visitedIds,
  hasWaterfall,
  getLocalMap,
  onClose,
  onSelectRegion,
  onTravelCoords,
  onTeleportLocal,
  onTeleportWaterfall,
  onTeleportPeak,
  onResetSpawn,
}: GlobeAtlasProps) {
  const globeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const topoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tab, setTab] = useState<'globe' | 'local'>('globe');
  const [rotLon, setRotLon] = useState(currentLon);
  const [rotLat, setRotLat] = useState(Math.max(-55, Math.min(55, currentLat)));
  const [selected, setSelected] = useState<RegionBiomeProfile>(LANDMARK_REGIONS[0]);
  const [customLat, setCustomLat] = useState(String(currentLat.toFixed(3)));
  const [customLon, setCustomLon] = useState(String(currentLon.toFixed(3)));
  const [localData, setLocalData] = useState<LocalMapData | null>(null);
  const dragRef = useRef<{ active: boolean; x: number; y: number; moved: number }>({
    active: false,
    x: 0,
    y: 0,
    moved: 0,
  });

  useEffect(() => {
    if (open) {
      setRotLon(currentLon);
      setRotLat(Math.max(-55, Math.min(55, currentLat)));
      setCustomLat(currentLat.toFixed(3));
      setCustomLon(currentLon.toFixed(3));
      setLocalData(getLocalMap());
    }
  }, [open, currentLat, currentLon, getLocalMap]);

  // Draw orthographic Earth globe
  useEffect(() => {
    if (!open || tab !== 'globe' || !globeCanvasRef.current) return;
    const canvas = globeCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w, h) * 0.42;

    ctx.clearRect(0, 0, w, h);

    // Atmospheric outer limb scattering halo
    const halo = ctx.createRadialGradient(cx, cy, r * 0.9, cx, cy, r * 1.18);
    halo.addColorStop(0, 'rgba(92, 180, 240, 0.38)');
    halo.addColorStop(1, 'rgba(10, 20, 32, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.18, 0, Math.PI * 2);
    ctx.fill();

    // Ocean bathymetry shading
    const ocean = ctx.createRadialGradient(cx - r * 0.32, cy - r * 0.34, r * 0.08, cx, cy, r);
    ocean.addColorStop(0, '#2a6f92');
    ocean.addColorStop(0.55, '#133a56');
    ocean.addColorStop(1, '#071624');
    ctx.fillStyle = ocean;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    // Graticule lines & Equator accent
    for (let lat = -60; lat <= 60; lat += 30) {
      ctx.strokeStyle = lat === 0 ? 'rgba(235, 205, 138, 0.28)' : 'rgba(180, 215, 240, 0.14)';
      ctx.lineWidth = lat === 0 ? 1.3 : 1;
      ctx.beginPath();
      let started = false;
      for (let lon = -180; lon <= 180; lon += 6) {
        const p = project(lat, lon, rotLon, rotLat, r);
        if (p.visible) {
          if (!started) {
            ctx.moveTo(cx + p.x, cy + p.y);
            started = true;
          } else {
            ctx.lineTo(cx + p.x, cy + p.y);
          }
        } else {
          started = false;
        }
      }
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(180, 215, 240, 0.14)';
    ctx.lineWidth = 1;
    for (let lon = -180; lon < 180; lon += 30) {
      ctx.beginPath();
      let started = false;
      for (let lat = -84; lat <= 84; lat += 6) {
        const p = project(lat, lon, rotLon, rotLat, r);
        if (p.visible) {
          if (!started) {
            ctx.moveTo(cx + p.x, cy + p.y);
            started = true;
          } else {
            ctx.lineTo(cx + p.x, cy + p.y);
          }
        } else {
          started = false;
        }
      }
      ctx.stroke();
    }

    // Continental landmasses
    for (let pi = 0; pi < CONTINENTS.length; pi++) {
      const poly = CONTINENTS[pi];
      const isAntarctica = pi === CONTINENTS.length - 1;
      ctx.beginPath();
      let any = false;
      for (let i = 0; i < poly.length; i++) {
        const p = project(poly[i][1], poly[i][0], rotLon, rotLat, r);
        if (p.visible) {
          if (!any) {
            ctx.moveTo(cx + p.x, cy + p.y);
            any = true;
          } else {
            ctx.lineTo(cx + p.x, cy + p.y);
          }
        }
      }
      if (any) {
        ctx.closePath();
        ctx.fillStyle = isAntarctica ? 'rgba(220, 232, 242, 0.72)' : 'rgba(98, 146, 112, 0.78)';
        ctx.strokeStyle = isAntarctica ? 'rgba(240, 248, 255, 0.6)' : 'rgba(205, 235, 210, 0.48)';
        ctx.lineWidth = 1.1;
        ctx.fill();
        ctx.stroke();
      }
    }

    // Current player pin
    const pp = project(currentLat, currentLon, rotLon, rotLat, r);
    if (pp.visible) {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(cx + pp.x, cy + pp.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx + pp.x, cy + pp.y, 9, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Landmark pins
    for (const reg of LANDMARK_REGIONS) {
      const p = project(reg.lat, reg.lon, rotLon, rotLat, r);
      if (!p.visible) continue;
      const isSel = reg.id === selected.id;
      const visited = visitedIds.includes(reg.id);
      ctx.fillStyle = isSel ? '#f5b04a' : visited ? '#7cd99c' : '#efe7d6';
      ctx.beginPath();
      ctx.arc(cx + p.x, cy + p.y, isSel ? 7.5 : 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(10, 18, 28, 0.9)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = isSel ? '600 12px Inter, sans-serif' : '500 11px Inter, sans-serif';
      ctx.fillStyle = isSel ? '#fff3da' : 'rgba(235, 242, 248, 0.9)';
      ctx.fillText(reg.name, cx + p.x + 10, cy + p.y + 4);
    }

    ctx.restore();

    ctx.strokeStyle = 'rgba(155, 210, 245, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }, [open, tab, rotLon, rotLat, currentLat, currentLon, selected, visitedIds]);

  // Draw live local topographic map centered on player (click/tap to teleport!)
  useEffect(() => {
    if (!open || tab !== 'local' || !topoCanvasRef.current || !localData) return;
    const canvas = topoCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const { heights, waterLevel, grid, radius, waterfallDx, waterfallDz } = localData;
    const cellW = w / (grid - 1);
    const cellH = h / (grid - 1);

    const minH = Math.min(...heights);
    const maxH = Math.max(...heights, waterLevel + 10);

    for (let gz = 0; gz < grid - 1; gz++) {
      for (let gx = 0; gx < grid - 1; gx++) {
        const elev = heights[gz * grid + gx];
        if (elev < waterLevel) {
          const depth = Math.min(1, (waterLevel - elev) / 8);
          ctx.fillStyle = `rgb(${Math.round(28 - depth * 18)}, ${Math.round(110 - depth * 52)}, ${Math.round(135 - depth * 45)})`;
        } else {
          const t = Math.max(0, Math.min(1, (elev - waterLevel) / Math.max(1, maxH - waterLevel)));
          // Contour band lines
          const contour = Math.abs((elev % 6) - 3) < 0.38 ? -14 : 0;
          const rCol = Math.round(52 + t * 145 + contour);
          const gCol = Math.round(98 + t * 105 + contour);
          const bCol = Math.round(54 + t * 140 + contour);
          ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, rCol))}, ${Math.max(0, Math.min(255, gCol))}, ${Math.max(0, Math.min(255, bCol))})`;
        }
        ctx.fillRect(gx * cellW, gz * cellH, cellW + 1, cellH + 1);
      }
    }
    void minH;

    // Range rings & crosshairs
    const cx = w / 2;
    const cy = h / 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.25, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.44, 0, Math.PI * 2);
    ctx.stroke();

    // Waterfall landmark marker
    if (waterfallDx !== null && waterfallDz !== null) {
      const wx = cx + (waterfallDx / radius) * (w / 2);
      const wz = cy + (waterfallDz / radius) * (h / 2);
      if (wx >= 6 && wx <= w - 6 && wz >= 6 && wz <= h - 6) {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(wx, wz, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.font = '600 11px Inter, sans-serif';
        ctx.fillStyle = '#e6f7ff';
        ctx.fillText('Waterfall', wx + 9, wz + 4);
      }
    }

    // Player heading arrow (map up = North = -Z, camYaw 0 = South = +Z)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(((180 - headingDeg) * Math.PI) / 180);
    ctx.fillStyle = '#f5b04a';
    ctx.strokeStyle = '#0d1520';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // North compass badge
    ctx.font = '600 11px Inter, sans-serif';
    ctx.fillStyle = 'rgba(255,245,220,0.9)';
    ctx.fillText('N', cx - 4, 16);
  }, [open, tab, localData, headingDeg]);

  const regionButtons = useMemo(
    () =>
      LANDMARK_REGIONS.map((reg) => {
        const active = selected.id === reg.id;
        const visited = visitedIds.includes(reg.id);
        return (
          <button
            key={reg.id}
            onClick={() => {
              setSelected(reg);
              setRotLon(reg.lon);
              setRotLat(Math.max(-55, Math.min(55, reg.lat)));
              setCustomLat(reg.lat.toFixed(3));
              setCustomLon(reg.lon.toFixed(3));
            }}
            className={`w-full text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
              active
                ? 'bg-[#e5a84e]/20 border-[#e5a84e]/60 text-[#fff6e5]'
                : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs font-semibold tracking-wide truncate">{reg.name}</span>
                <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-[#f2d69f]">
                  {reg.category}
                </span>
              </div>
              <span className="shrink-0 text-[10px] uppercase tracking-wider text-slate-400">
                {visited ? 'Visited' : reg.country}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 truncate mt-0.5">{reg.subtitle}</div>
          </button>
        );
      }),
    [selected.id, visitedIds],
  );

  if (!open) return null;

  const handleGlobeTap = (clientX: number, clientY: number) => {
    const canvas = globeCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = ((clientX - rect.left) / rect.width) * canvas.width - canvas.width / 2;
    const my = ((clientY - rect.top) / rect.height) * canvas.height - canvas.height / 2;
    const r = Math.min(canvas.width, canvas.height) * 0.42;

    let closest: RegionBiomeProfile | null = null;
    let bestD = 26;
    for (const reg of LANDMARK_REGIONS) {
      const p = project(reg.lat, reg.lon, rotLon, rotLat, r);
      if (!p.visible) continue;
      const d = Math.hypot(mx - p.x, my - p.y);
      if (d < bestD) {
        bestD = d;
        closest = reg;
      }
    }
    if (closest) {
      setSelected(closest);
      setCustomLat(closest.lat.toFixed(3));
      setCustomLon(closest.lon.toFixed(3));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060c14]/90 p-3 sm:p-4">
      <div className="relative w-full max-w-4xl rounded-2xl border border-white/15 bg-[#0c1622] shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-[1.15fr_0.85fr] max-h-[92vh]">
        <button
          onClick={onClose}
          aria-label="Close atlas"
          className="absolute top-3 right-3 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/45 text-slate-200 hover:bg-white/15 cursor-pointer"
        >
          <X size={16} />
        </button>

        {/* Left: Switchable Globe / Local Topo Radar Map */}
        <div className="flex flex-col items-center justify-center p-4 bg-[#09121d] border-b md:border-b-0 md:border-r border-white/10">
          <div className="flex items-center gap-2 self-start mb-3">
            <button
              onClick={() => setTab('globe')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                tab === 'globe'
                  ? 'bg-[#d99b43] text-[#101822]'
                  : 'bg-white/8 text-slate-300 hover:bg-white/15'
              }`}
            >
              <Globe size={13} />
              Earth Globe
            </button>
            <button
              onClick={() => {
                setLocalData(getLocalMap());
                setTab('local');
              }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                tab === 'local'
                  ? 'bg-[#d99b43] text-[#101822]'
                  : 'bg-white/8 text-slate-300 hover:bg-white/15'
              }`}
            >
              <MapIcon size={13} />
              Local Map (Tap Teleport)
            </button>
          </div>

          {tab === 'globe' ? (
            <>
              <canvas
                ref={globeCanvasRef}
                width={420}
                height={420}
                className="w-full max-w-[350px] aspect-square cursor-grab active:cursor-grabbing touch-none"
                onPointerDown={(e) => {
                  dragRef.current = { active: true, x: e.clientX, y: e.clientY, moved: 0 };
                }}
                onPointerMove={(e) => {
                  if (!dragRef.current.active) return;
                  const dx = e.clientX - dragRef.current.x;
                  const dy = e.clientY - dragRef.current.y;
                  dragRef.current.moved += Math.abs(dx) + Math.abs(dy);
                  dragRef.current.x = e.clientX;
                  dragRef.current.y = e.clientY;
                  setRotLon((v) => v - dx * 0.45);
                  setRotLat((v) => Math.max(-70, Math.min(70, v + dy * 0.4)));
                }}
                onPointerUp={(e) => {
                  if (dragRef.current.moved < 8) {
                    handleGlobeTap(e.clientX, e.clientY);
                  }
                  dragRef.current.active = false;
                }}
                onPointerLeave={() => {
                  dragRef.current.active = false;
                }}
              />
              <div className="mt-2 text-[11px] text-slate-400 text-center">
                Drag to spin · Tap pins to select ·{' '}
                <span className="tabular-nums text-slate-200">
                  {Math.abs(currentLat).toFixed(2)}°{currentLat >= 0 ? 'N' : 'S'},{' '}
                  {Math.abs(currentLon).toFixed(2)}°{currentLon >= 0 ? 'E' : 'W'}
                </span>
              </div>
            </>
          ) : (
            <>
              <canvas
                ref={topoCanvasRef}
                width={380}
                height={380}
                className="w-full max-w-[340px] aspect-square rounded-xl border border-white/15 cursor-crosshair touch-none shadow-inner"
                onClick={(e) => {
                  if (!localData || !topoCanvasRef.current) return;
                  const rect = topoCanvasRef.current.getBoundingClientRect();
                  const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
                  const nz = ((e.clientY - rect.top) / rect.height) * 2 - 1;
                  onTeleportLocal(nx * localData.radius, nz * localData.radius);
                  onClose();
                }}
              />
              <div className="mt-2 text-[11px] text-slate-300 text-center">
                Tap anywhere on the topographic map to teleport instantly (±120m range)
              </div>
            </>
          )}
        </div>

        {/* Right: Quick Teleport & Expedition Destinations */}
        <div className="flex flex-col p-4 sm:p-5 gap-3 overflow-y-auto">
          <div>
            <h2 className="text-base font-semibold tracking-wide text-[#f6efe2]">
              Fast Travel & Teleport
            </h2>
            <p className="text-xs text-slate-400">
              Jump across Earth biomes or teleport to local landmarks.
            </p>
          </div>

          {/* Local Quick Teleport Pills */}
          <div className="grid grid-cols-3 gap-1.5">
            {hasWaterfall && (
              <button
                onClick={() => {
                  onTeleportWaterfall();
                  onClose();
                }}
                className="flex flex-col items-center gap-1 rounded-lg border border-sky-400/30 bg-sky-500/12 hover:bg-sky-500/22 py-2 px-1 text-[10px] font-medium text-sky-100 cursor-pointer"
              >
                <Waves size={13} />
                Waterfall
              </button>
            )}
            <button
              onClick={() => {
                onTeleportPeak();
                onClose();
              }}
              className="flex flex-col items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-500/12 hover:bg-emerald-500/22 py-2 px-1 text-[10px] font-medium text-emerald-100 cursor-pointer"
            >
              <Mountain size={13} />
              High Peak
            </button>
            <button
              onClick={() => {
                onResetSpawn();
                onClose();
              }}
              className="flex flex-col items-center gap-1 rounded-lg border border-white/15 bg-white/8 hover:bg-white/16 py-2 px-1 text-[10px] font-medium text-slate-200 cursor-pointer"
            >
              <Compass size={13} />
              Overlook
            </button>
          </div>

          <div className="grid grid-cols-1 gap-1.5">{regionButtons}</div>

          <div className="grid grid-cols-[1fr_auto] gap-2">
            <button
              onClick={() => {
                onSelectRegion(selected.id);
                onClose();
              }}
              className="flex items-center justify-center gap-2 rounded-lg bg-[#d99b43] hover:bg-[#e5aa52] px-3 py-2.5 text-xs font-semibold text-[#101822] transition-colors cursor-pointer"
            >
              <MapPin size={14} />
              Teleport to {selected.name}
            </button>
            <button
              onClick={() => {
                const rand = LANDMARK_REGIONS[Math.floor(Math.random() * LANDMARK_REGIONS.length)];
                onSelectRegion(rand.id);
                onClose();
              }}
              title="Random Earth Teleport"
              className="flex items-center justify-center rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 px-3 text-slate-100 cursor-pointer"
            >
              <Shuffle size={14} />
            </button>
          </div>

          <div className="mt-1 pt-2.5 border-t border-white/10">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1.5">
              Teleport to Earth Coordinates
            </div>
            <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
              <input
                type="number"
                step="0.1"
                value={customLat}
                onChange={(e) => setCustomLat(e.target.value)}
                placeholder="Lat"
                className="rounded-md border border-white/15 bg-black/35 px-2.5 py-1.5 text-xs tabular-nums text-slate-100 outline-none focus:border-[#e5a84e]"
              />
              <input
                type="number"
                step="0.1"
                value={customLon}
                onChange={(e) => setCustomLon(e.target.value)}
                placeholder="Lon"
                className="rounded-md border border-white/15 bg-black/35 px-2.5 py-1.5 text-xs tabular-nums text-slate-100 outline-none focus:border-[#e5a84e]"
              />
              <button
                onClick={() => {
                  const lat = Math.max(-85, Math.min(85, Number(customLat) || 0));
                  const lon = Math.max(-180, Math.min(180, Number(customLon) || 0));
                  onTravelCoords(lat, lon);
                  onClose();
                }}
                className="flex items-center gap-1 rounded-md border border-white/20 bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-medium text-slate-100 cursor-pointer"
              >
                <Navigation size={12} />
                Go
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
