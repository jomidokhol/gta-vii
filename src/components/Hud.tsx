import {
  Camera,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudRain,
  CloudSnow,
  Coins,
  Compass,
  EyeOff,
  Gamepad2,
  Globe,
  Mountain,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { useState } from 'react';
import type {
  CameraMode,
  ColorGradePreset,
  GamePhase,
  HudSnapshot,
  OutfitPreset,
  WeatherMode,
  WorldSettings,
} from '../game/types';
import { LANDMARK_REGIONS } from '../game/world';

interface HudProps {
  phase: GamePhase;
  hud: HudSnapshot;
  settings: WorldSettings;
  onStart: () => void;
  onResume: () => void;
  onReset: () => void;
  onPause: () => void;
  onOpenGlobe: () => void;
  onInteract: () => void;
  onUpdateSettings: (patch: Partial<WorldSettings>) => void;
}

type DockTab = 'world' | 'graphics' | 'engine';

function formatClock(hours: number): string {
  const h = Math.floor(((hours % 24) + 24) % 24);
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function compassLabel(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

export function Hud({
  phase,
  hud,
  settings,
  onStart,
  onResume,
  onReset,
  onPause,
  onOpenGlobe,
  onInteract,
  onUpdateSettings,
}: HudProps) {
  const [dockOpen, setDockOpen] = useState(true);
  const [dockTab, setDockTab] = useState<DockTab>('world');
  const [zenMode, setZenMode] = useState(false);

  if (phase === 'title') {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-between py-12 px-6">
        <div className="flex flex-col items-center text-center mt-2">
          <svg
            viewBox="0 0 560 112"
            className="w-[min(86vw,520px)] h-auto drop-shadow-[0_4px_24px_rgba(8,16,28,0.65)]"
            aria-label="TERRA ODYSSEY"
          >
            <g fill="none" stroke="#f5e6c8" strokeOpacity="0.82" strokeWidth="1.4">
              <circle cx="280" cy="22" r="14" />
              <path d="M266 22 Q280 12 294 22 Q280 32 266 22 Z" />
              <line x1="280" y1="8" x2="280" y2="36" />
              <line x1="150" y1="22" x2="256" y2="22" strokeOpacity="0.45" />
              <line x1="304" y1="22" x2="410" y2="22" strokeOpacity="0.45" />
            </g>
            <text
              x="280"
              y="76"
              textAnchor="middle"
              fill="#f8f2e6"
              fontFamily="Georgia, 'Times New Roman', serif"
              fontSize="50"
              letterSpacing="11"
              fontWeight="400"
            >
              TERRA ODYSSEY
            </text>
            <text
              x="280"
              y="100"
              textAnchor="middle"
              fill="#e4d2ae"
              fontFamily="Inter, system-ui, sans-serif"
              fontSize="11"
              letterSpacing="6.5"
              fontWeight="500"
            >
              OPEN WORLD EARTH EXPEDITION
            </text>
          </svg>
        </div>

        <div className="flex flex-col items-center gap-4 mb-2">
          <button
            onClick={onStart}
            className="pointer-events-auto group flex items-center gap-3 rounded-full border border-[#f5e6c8]/55 bg-[#0e1926]/82 hover:bg-[#d99b43] hover:border-[#f5e6c8] hover:text-[#101822] px-9 py-3.5 text-sm font-semibold tracking-[0.22em] text-[#f8f2e6] transition-colors shadow-[0_10px_32px_rgba(0,0,0,0.42)] cursor-pointer"
          >
            <Play size={14} className="fill-current" />
            ENTER WORLD
          </button>
          <div className="text-[11px] tracking-[0.14em] uppercase text-[#eef2f6]/85 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] text-center">
            WASD / Joystick Move · Shift Sprint · Space Jump / Glide · F Drive / Shop / Home · M Globe · Esc Pause
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-4">
        {!zenMode ? (
          <div className="flex items-start justify-between gap-3">
            {/* Top-left: Region, Compass & Earth Coordinates */}
            <div className="flex flex-col gap-1 rounded-xl border border-white/12 bg-[#0a131f]/78 px-3 py-2 shadow-lg">
              <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-[#f7eedc]">
                <Compass size={13} className="text-[#e5b35c]" />
                <span>{hud.regionName}</span>
                <span className="hidden sm:inline text-[10px] font-normal uppercase tracking-widest text-slate-400">
                  {hud.regionCountry}
                </span>
              </div>
              <div className="flex items-center gap-2.5 text-[11px] tabular-nums text-slate-300">
                <span>
                  {Math.abs(hud.lat).toFixed(3)}°{hud.lat >= 0 ? 'N' : 'S'}{' '}
                  {Math.abs(hud.lon).toFixed(3)}°{hud.lon >= 0 ? 'E' : 'W'}
                </span>
                <span className="text-white/25">|</span>
                <span className="flex items-center gap-1">
                  <Mountain size={11} className="text-slate-400" />
                  {hud.altitude}m
                </span>
                <span className="hidden sm:inline text-white/25">|</span>
                <span className="hidden sm:inline">
                  {compassLabel(hud.headingDeg)} {hud.headingDeg}°
                </span>
              </div>
            </div>

            {/* Top-right: Wind / State & Action Buttons */}
            <div className="flex flex-col items-end gap-2">
              <div className="flex items-center gap-2 rounded-xl border border-white/12 bg-[#0a131f]/78 px-3 py-2 shadow-lg">
                <div className="flex items-center gap-1 text-[11px] tabular-nums text-slate-200">
                  <Wind size={12} className="text-[#9dcbe8]" />
                  <span>{hud.windSpeed} m/s</span>
                </div>
                <span className="text-white/20">|</span>
                <div className="text-[11px] tabular-nums text-[#f2dfb7]">
                  {formatClock(hud.timeOfDay)}
                </div>
                <span className="text-white/20">|</span>
                <div className="flex items-center gap-1 text-[11px] tabular-nums text-[#f5d27a]">
                  <Coins size={12} className="text-[#f5c451]" />
                  <span>{hud.coins}</span>
                </div>
                <span className="text-white/20">|</span>
                <div className="flex items-center gap-1 text-[11px] capitalize text-slate-200">
                  {hud.activeWeather === 'rain' ? (
                    <CloudRain size={12} className="text-sky-300" />
                  ) : hud.activeWeather === 'snow' ? (
                    <CloudSnow size={12} className="text-slate-100" />
                  ) : hud.activeWeather === 'mist' ? (
                    <Cloud size={12} className="text-slate-300" />
                  ) : (
                    <Sun size={12} className="text-amber-300" />
                  )}
                  <span className="hidden sm:inline">{hud.activeWeather}</span>
                </div>
              </div>

              <div className="pointer-events-auto flex items-center gap-1.5">
                <button
                  onClick={() =>
                    onUpdateSettings({ showMobileControls: !settings.showMobileControls })
                  }
                  title="Toggle Mobile Joystick"
                  className={`flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium cursor-pointer ${
                    settings.showMobileControls
                      ? 'border-[#e5b35c]/60 bg-[#d99b43]/25 text-[#f7e2b5]'
                      : 'border-white/15 bg-[#0a131f]/82 text-slate-200 hover:bg-white/15'
                  }`}
                >
                  <Gamepad2 size={13} />
                  <span className="hidden sm:inline">Stick</span>
                </button>
                <button
                  onClick={onOpenGlobe}
                  title="Earth Globe Atlas (M)"
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-[#0a131f]/82 hover:bg-white/15 px-2.5 text-[11px] font-medium text-slate-100 cursor-pointer"
                >
                  <Globe size={13} className="text-[#e5b35c]" />
                  <span className="hidden sm:inline">Globe</span>
                </button>
                <button
                  onClick={() => onUpdateSettings({ muted: !settings.muted })}
                  title={settings.muted ? 'Unmute Audio' : 'Mute Audio'}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#0a131f]/82 hover:bg-white/15 text-slate-200 cursor-pointer"
                >
                  {settings.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                </button>
                <button
                  onClick={() => setZenMode(true)}
                  title="Zen Mode (Hide HUD)"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#0a131f]/82 hover:bg-white/15 text-slate-200 cursor-pointer"
                >
                  <EyeOff size={13} />
                </button>
                <button
                  onClick={onPause}
                  title="Pause (Esc)"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#0a131f]/82 hover:bg-white/15 text-slate-200 cursor-pointer"
                >
                  <Pause size={13} />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex justify-end">
            <button
              onClick={() => setZenMode(false)}
              className="pointer-events-auto rounded-lg border border-white/15 bg-[#0a131f]/75 px-3 py-1.5 text-[11px] text-slate-200 hover:bg-white/15 cursor-pointer"
            >
              Show HUD
            </button>
          </div>
        )}

        {/* Bottom-center: Contextual Status + Collapsible Tabbed Dock */}
        {!zenMode && (
          <div className="flex flex-col items-center gap-1.5">
            <div className="flex items-center gap-3">
              {hud.stamina < 99 && (
                <div className="flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0a131f]/78 px-3 py-1">
                  <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full bg-[#e5b35c] transition-all duration-100"
                      style={{ width: `${hud.stamina}%` }}
                    />
                  </div>
                </div>
              )}
              {(hud.activeVehicle || hud.nearbyPrompt) && (
                <button
                  onClick={onInteract}
                  className="pointer-events-auto flex items-center gap-2 rounded-full border border-[#e5b35c]/70 bg-[#0d1a29]/90 hover:bg-[#d99b43] hover:text-[#101822] px-4 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#f7e2b5] shadow-lg transition-colors cursor-pointer"
                >
                  <span className="rounded bg-[#e5b35c]/25 px-1.5 py-0.5 text-[10px]">F</span>
                  <span>
                    {hud.activeVehicle
                      ? `Exit ${hud.activeVehicle}`
                      : hud.nearbyPrompt?.label}
                  </span>
                </button>
              )}
              {(hud.gliding || hud.inWater || hud.nearWaterfall) && !hud.activeVehicle && (
                <div className="rounded-full border border-white/15 bg-[#0a131f]/78 px-3 py-0.5 text-[10px] uppercase tracking-[0.16em] text-[#f4e4c4]">
                  {hud.gliding
                    ? 'Gliding · Space Stow'
                    : hud.inWater
                      ? 'Swimming · Space Ascend'
                      : 'Waterfall Mist'}
                </div>
              )}
            </div>

            <div className="pointer-events-auto flex items-center gap-1">
              <button
                onClick={() => setDockOpen((v) => !v)}
                className="flex items-center gap-1 rounded-t-lg border border-b-0 border-white/12 bg-[#0a131f]/86 px-3 py-0.5 text-[10px] uppercase tracking-[0.16em] text-slate-300 hover:text-white cursor-pointer"
              >
                {dockOpen ? <ChevronDown size={11} /> : <ChevronUp size={11} />}
                <span>{dockOpen ? 'Hide' : 'Controls'}</span>
              </button>
              {dockOpen &&
                (['world', 'graphics', 'engine'] as DockTab[]).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setDockTab(tab)}
                    className={`rounded-t-lg border border-b-0 px-2.5 py-0.5 text-[10px] uppercase tracking-[0.14em] cursor-pointer ${
                      dockTab === tab
                        ? 'border-[#e5b35c]/50 bg-[#0d1a29]/95 text-[#f7e2b5]'
                        : 'border-white/10 bg-[#0a131f]/70 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
            </div>

            {dockOpen && (
              <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-xl border border-white/14 bg-[#0a131f]/88 px-4 py-2.5 shadow-2xl max-w-[min(96vw,920px)]">
                {dockTab === 'world' && (
                  <>
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 mr-1">
                        Weather
                      </span>
                      {(['auto', 'clear', 'mist', 'rain', 'snow'] as WeatherMode[]).map((w) => (
                        <button
                          key={w}
                          onClick={() => onUpdateSettings({ weather: w })}
                          className={`rounded-md px-2 py-1 text-[10px] font-medium capitalize cursor-pointer ${
                            settings.weather === w
                              ? 'bg-[#d99b43] text-[#0e1620]'
                              : 'bg-white/6 text-slate-300 hover:bg-white/15'
                          }`}
                        >
                          {w}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <Sun size={12} className="text-[#e5b35c]" />
                      <input
                        type="range"
                        min={0}
                        max={24}
                        step={0.1}
                        value={settings.timeOfDay}
                        onChange={(e) =>
                          onUpdateSettings({ timeOfDay: Number(e.target.value), autoTime: false })
                        }
                        className="terra-slider w-20"
                      />
                      <button
                        onClick={() => onUpdateSettings({ autoTime: !settings.autoTime })}
                        className={`rounded-md px-1.5 py-0.5 text-[9px] uppercase tracking-wider cursor-pointer ${
                          settings.autoTime
                            ? 'bg-[#e5b35c]/25 text-[#f7e2b5] border border-[#e5b35c]/50'
                            : 'bg-white/6 text-slate-400 hover:bg-white/15'
                        }`}
                      >
                        Auto
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 mr-1">
                        Suit
                      </span>
                      {(['terracotta', 'fjord', 'obsidian'] as OutfitPreset[]).map((o) => (
                        <button
                          key={o}
                          onClick={() => onUpdateSettings({ outfit: o })}
                          className={`rounded-md px-2 py-1 text-[10px] capitalize cursor-pointer ${
                            settings.outfit === o
                              ? 'bg-slate-200 text-[#0c141f] font-medium'
                              : 'bg-white/6 text-slate-300 hover:bg-white/15'
                          }`}
                        >
                          {o}
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {dockTab === 'graphics' && (
                  <>
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 mr-1">
                        Grade
                      </span>
                      {(['natural', 'golden', 'nordic', 'vivid'] as ColorGradePreset[]).map((g) => (
                        <button
                          key={g}
                          onClick={() => onUpdateSettings({ colorGrade: g })}
                          className={`rounded-md px-2 py-1 text-[10px] font-medium capitalize cursor-pointer ${
                            settings.colorGrade === g
                              ? 'bg-slate-200 text-[#0c141f]'
                              : 'bg-white/6 text-slate-300 hover:bg-white/15'
                          }`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1">
                      <Camera size={12} className="text-slate-400 mr-0.5" />
                      {(['third', 'first', 'cine'] as CameraMode[]).map((cm) => (
                        <button
                          key={cm}
                          onClick={() => onUpdateSettings({ cameraMode: cm })}
                          className={`rounded-md px-2 py-1 text-[10px] font-medium uppercase cursor-pointer ${
                            settings.cameraMode === cm
                              ? 'bg-sky-400/25 text-sky-100 border border-sky-300/40'
                              : 'bg-white/6 text-slate-300 hover:bg-white/15'
                          }`}
                        >
                          {cm === 'third' ? '3P' : cm === 'first' ? '1P' : 'Cine'}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400">
                        Fog/Draw
                      </span>
                      <input
                        type="range"
                        min={220}
                        max={760}
                        step={20}
                        value={settings.drawDistance}
                        onChange={(e) =>
                          onUpdateSettings({ drawDistance: Number(e.target.value) })
                        }
                        className="terra-slider w-20"
                      />
                      <span className="text-[10px] tabular-nums text-slate-200 w-9">
                        {settings.drawDistance}m
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() =>
                          onUpdateSettings({ planarReflection: !settings.planarReflection })
                        }
                        className={`rounded-md px-2 py-1 text-[10px] cursor-pointer ${
                          settings.planarReflection
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35'
                            : 'bg-white/5 text-slate-500'
                        }`}
                      >
                        Reflect
                      </button>
                      <button
                        onClick={() => onUpdateSettings({ volumetricFog: !settings.volumetricFog })}
                        className={`rounded-md px-2 py-1 text-[10px] cursor-pointer ${
                          settings.volumetricFog
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35'
                            : 'bg-white/5 text-slate-500'
                        }`}
                      >
                        Vol Fog
                      </button>
                      <button
                        onClick={() => onUpdateSettings({ particles: !settings.particles })}
                        className={`rounded-md px-2 py-1 text-[10px] cursor-pointer ${
                          settings.particles
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35'
                            : 'bg-white/5 text-slate-500'
                        }`}
                      >
                        FX
                      </button>
                    </div>
                  </>
                )}

                {dockTab === 'engine' && (
                  <>
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        onClick={() => onUpdateSettings({ lodEnabled: !settings.lodEnabled })}
                        className={`rounded-md px-2 py-1 text-[10px] cursor-pointer ${
                          settings.lodEnabled
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35'
                            : 'bg-white/5 text-slate-500'
                        }`}
                      >
                        LOD
                      </button>
                      <button
                        onClick={() =>
                          onUpdateSettings({ worldStreaming: !settings.worldStreaming })
                        }
                        className={`rounded-md px-2 py-1 text-[10px] cursor-pointer ${
                          settings.worldStreaming
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35'
                            : 'bg-white/5 text-slate-500'
                        }`}
                      >
                        Streaming
                      </button>
                      <button
                        onClick={() =>
                          onUpdateSettings({ frustumCulling: !settings.frustumCulling })
                        }
                        className={`rounded-md px-2 py-1 text-[10px] cursor-pointer ${
                          settings.frustumCulling
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35'
                            : 'bg-white/5 text-slate-500'
                        }`}
                      >
                        Frustum Cull
                      </button>
                      <button
                        onClick={() =>
                          onUpdateSettings({ occlusionCulling: !settings.occlusionCulling })
                        }
                        className={`rounded-md px-2 py-1 text-[10px] cursor-pointer ${
                          settings.occlusionCulling
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35'
                            : 'bg-white/5 text-slate-500'
                        }`}
                      >
                        Occlusion Cull
                      </button>
                      <button
                        onClick={() =>
                          onUpdateSettings({ backfaceCulling: !settings.backfaceCulling })
                        }
                        className={`rounded-md px-2 py-1 text-[10px] cursor-pointer ${
                          settings.backfaceCulling
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35'
                            : 'bg-white/5 text-slate-500'
                        }`}
                      >
                        Backface Cull
                      </button>
                    </div>

                    <div className="flex items-center gap-2 text-[10px] tabular-nums text-slate-300 border-l border-white/15 pl-3">
                      <span>
                        Chunks: <strong className="text-slate-100">{hud.engineStats.visibleChunks}</strong>/
                        {hud.engineStats.loadedChunks}
                      </span>
                      <span>
                        Culled: <strong className="text-amber-200">{hud.engineStats.frustumCulled}F</strong>{' '}
                        <strong className="text-sky-200">{hud.engineStats.occlusionCulled}O</strong>
                      </span>
                      <span>
                        LOD: <strong className="text-emerald-200">{hud.engineStats.lodHigh}</strong>/
                        {hud.engineStats.lodMid}/{hud.engineStats.lodLow}
                      </span>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {phase === 'paused' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#060c14]/78 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#0d1724] p-6 shadow-2xl">
            <h2 className="text-lg font-semibold tracking-wider text-[#f7eedc]">Expedition Paused</h2>
            <p className="mt-1 text-xs text-slate-400 tabular-nums">
              {hud.regionName} · {hud.distanceTraveledKm.toFixed(2)} km traveled ·{' '}
              {hud.landmarksVisited.length}/{LANDMARK_REGIONS.length} destinations visited
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                onClick={onResume}
                className="flex items-center justify-center gap-2 rounded-lg bg-[#d99b43] hover:bg-[#e5aa52] px-4 py-2.5 text-sm font-semibold text-[#101822] cursor-pointer"
              >
                <Play size={14} className="fill-current" />
                Resume Journey
              </button>
              <button
                onClick={() => {
                  onResume();
                  onOpenGlobe();
                }}
                className="flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/8 hover:bg-white/15 px-4 py-2 text-sm text-slate-100 cursor-pointer"
              >
                <Globe size={14} />
                Open Globe Atlas
              </button>
              <button
                onClick={() => {
                  onReset();
                  onResume();
                }}
                className="flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/12 px-4 py-2 text-sm text-slate-200 cursor-pointer"
              >
                <RotateCcw size={14} />
                Return to Overlook
              </button>
            </div>
            <div className="mt-5 border-t border-white/10 pt-3 text-[11px] leading-relaxed text-slate-400">
              <div>
                <span className="text-slate-200">WASD / Joystick</span> Move ·{' '}
                <span className="text-slate-200">Shift</span> Sprint
              </div>
              <div>
                <span className="text-slate-200">Space / Jump</span> Jump / Paraglider / Swim Up
              </div>
              <div>
                <span className="text-slate-200">Drag / Q / E</span> Look ·{' '}
                <span className="text-slate-200">F</span> Drive / Shop / Home ·{' '}
                <span className="text-slate-200">V</span> Camera ·{' '}
                <span className="text-slate-200">M</span> Globe
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
