import { Coins, Home, ShoppingBag, Sparkles, Store, Sun, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GlobeAtlas } from './components/GlobeAtlas';
import { Hud } from './components/Hud';
import { MobileControls } from './components/MobileControls';
import { TerraEngine } from './game/engine';
import type { GamePhase, HudSnapshot, OutfitPreset, WorldSettings } from './game/types';
import { LANDMARK_REGIONS } from './game/world';

const isTouchDevice =
  typeof window !== 'undefined' &&
  ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 768);

const INITIAL_SETTINGS: WorldSettings = {
  weather: 'auto',
  timeOfDay: LANDMARK_REGIONS[0].defaultTime,
  autoTime: false,
  colorGrade: 'natural',
  cameraMode: 'third',
  planarReflection: true,
  volumetricFog: true,
  particles: true,
  muted: false,
  drawDistance: 420,
  lodEnabled: true,
  worldStreaming: true,
  frustumCulling: true,
  occlusionCulling: true,
  backfaceCulling: true,
  outfit: 'terracotta',
  showMobileControls: isTouchDevice,
};

const INITIAL_HUD: HudSnapshot = {
  lat: LANDMARK_REGIONS[0].lat,
  lon: LANDMARK_REGIONS[0].lon,
  altitude: 4,
  speed: 0,
  headingDeg: 180,
  windSpeed: 2.9,
  windDirDeg: 65,
  stamina: 100,
  motionState: 'idle',
  activeWeather: LANDMARK_REGIONS[0].defaultWeather,
  timeOfDay: LANDMARK_REGIONS[0].defaultTime,
  regionName: LANDMARK_REGIONS[0].name,
  regionCountry: LANDMARK_REGIONS[0].country,
  distanceTraveledKm: 0,
  landmarksVisited: [LANDMARK_REGIONS[0].id],
  surface: 'grass',
  nearWaterfall: false,
  inWater: false,
  gliding: false,
  activeVehicle: null,
  nearbyPrompt: null,
  coins: 120,
  fps: 60,
  engineStats: {
    loadedChunks: 9,
    visibleChunks: 9,
    frustumCulled: 0,
    occlusionCulled: 0,
    lodHigh: 9,
    lodMid: 0,
    lodLow: 0,
    queuedChunks: 0,
  },
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TerraEngine | null>(null);
  const phaseRef = useRef<GamePhase>('title');

  const [phase, setPhase] = useState<GamePhase>('title');
  const [globeOpen, setGlobeOpen] = useState(false);
  const [placeModal, setPlaceModal] = useState<'market' | 'store' | 'home' | null>(null);
  const [placeToast, setPlaceToast] = useState<string | null>(null);
  const [settings, setSettings] = useState<WorldSettings>(INITIAL_SETTINGS);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    if (!mountRef.current) return;
    const engine = new TerraEngine(
      mountRef.current,
      (snapshot) => setHud(snapshot),
      () => {
        if (phaseRef.current === 'title') return;
        const next: GamePhase = phaseRef.current === 'paused' ? 'playing' : 'paused';
        engineRef.current?.setPhase(next);
        setPhase(next);
      },
      () => {
        if (phaseRef.current === 'title') return;
        setGlobeOpen((prev) => !prev);
      },
      () => {
        setPhase('playing');
      },
      (mode) => {
        setSettings((prev) => ({ ...prev, cameraMode: mode }));
      },
      (kind) => {
        setPlaceToast(null);
        setPlaceModal(kind);
      },
    );
    engine.applySettings(INITIAL_SETTINGS);
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback(() => {
    engineRef.current?.startGame();
    setPhase('playing');
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.setPhase('playing');
    setPhase('playing');
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.setPhase('paused');
    setPhase('paused');
  }, []);

  const handleReset = useCallback(() => {
    engineRef.current?.resetSpawn();
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<WorldSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      engineRef.current?.applySettings(next);
      return next;
    });
  }, []);

  const handleSelectRegion = useCallback((regionId: string) => {
    const found = LANDMARK_REGIONS.find((r) => r.id === regionId);
    engineRef.current?.travelToRegion(regionId);
    if (found) {
      setSettings((prev) => ({
        ...prev,
        timeOfDay: found.defaultTime,
        weather: prev.weather === 'auto' ? 'auto' : prev.weather,
      }));
    }
  }, []);

  const handleTravelCoords = useCallback((lat: number, lon: number) => {
    engineRef.current?.travelToCoords(lat, lon);
  }, []);

  const handleMobileMove = useCallback((x: number, y: number, sprinting: boolean) => {
    engineRef.current?.setMobileInput(x, y, sprinting);
  }, []);

  const handleMobileJump = useCallback(() => {
    engineRef.current?.triggerJumpOrGlide();
  }, []);

  const handleCycleCamera = useCallback(() => {
    engineRef.current?.cycleCameraMode();
  }, []);

  const handleGetLocalMap = useCallback(() => {
    return engineRef.current?.getLocalMapSnapshot(120, 30) ?? null;
  }, []);

  const handleTeleportLocal = useCallback((dx: number, dz: number) => {
    engineRef.current?.teleportToLocal(dx, dz);
  }, []);

  const handleTeleportWaterfall = useCallback(() => {
    engineRef.current?.teleportToWaterfall();
  }, []);

  const handleTeleportPeak = useCallback(() => {
    engineRef.current?.teleportToPeak();
  }, []);

  const handleInteract = useCallback(() => {
    engineRef.current?.interact();
  }, []);

  const handleClosePlace = useCallback(() => {
    setPlaceModal(null);
    setPlaceToast(null);
  }, []);

  const showToast = useCallback((msg: string) => {
    setPlaceToast(msg);
  }, []);

  const currentRegionHasWaterfall =
    LANDMARK_REGIONS.find((r) => r.name === hud.regionName)?.hasWaterfall ?? true;

  const mobileActionLabel = hud.activeVehicle
    ? `Exit ${hud.activeVehicle}`
    : hud.nearbyPrompt?.label ?? null;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0a1017] touch-none">
      {/* Isolated full-bleed WebGL canvas container */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full touch-none" />

      <Hud
        phase={phase}
        hud={hud}
        settings={settings}
        onStart={handleStart}
        onResume={handleResume}
        onReset={handleReset}
        onPause={handlePause}
        onOpenGlobe={() => setGlobeOpen(true)}
        onInteract={handleInteract}
        onUpdateSettings={handleUpdateSettings}
      />

      <MobileControls
        visible={phase === 'playing' && settings.showMobileControls && !globeOpen && !placeModal}
        gliding={hud.gliding}
        actionLabel={mobileActionLabel}
        onMoveVector={handleMobileMove}
        onJumpOrGlide={handleMobileJump}
        onInteract={handleInteract}
        onCycleCamera={handleCycleCamera}
        onOpenGlobe={() => setGlobeOpen(true)}
      />

      {placeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060c14]/82 p-4">
          <div className="relative w-full max-w-md rounded-2xl border border-white/15 bg-[#0d1724] p-5 shadow-2xl">
            <button
              onClick={handleClosePlace}
              aria-label="Close panel"
              className="absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/8 text-slate-200 hover:bg-white/15 cursor-pointer"
            >
              <X size={15} />
            </button>

            <div className="flex items-center gap-2.5 text-[#f7eedc]">
              {placeModal === 'home' ? (
                <Home size={18} className="text-[#e5b35c]" />
              ) : placeModal === 'market' ? (
                <ShoppingBag size={18} className="text-[#e5b35c]" />
              ) : (
                <Store size={18} className="text-[#e5b35c]" />
              )}
              <div>
                <h2 className="text-base font-semibold tracking-wide capitalize">
                  {placeModal === 'home'
                    ? 'Explorer Home'
                    : placeModal === 'market'
                      ? `${hud.regionName} Market`
                      : 'Traveler Store'}
                </h2>
                <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                  <Coins size={11} className="text-[#f5c451]" />
                  <span>{hud.coins} coins available</span>
                </p>
              </div>
            </div>

            {placeToast && (
              <div className="mt-3 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-100">
                {placeToast}
              </div>
            )}

            <div className="mt-4 flex flex-col gap-2">
              {placeModal === 'home' ? (
                <>
                  <button
                    onClick={() => {
                      engineRef.current?.refillStamina();
                      handleUpdateSettings({ timeOfDay: 8.5, autoTime: false });
                      showToast('Rested peacefully — Stamina 100% & morning sky!');
                    }}
                    className="flex items-center justify-between rounded-lg border border-white/12 bg-white/8 hover:bg-white/15 px-3.5 py-2.5 text-xs text-slate-100 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Sun size={14} className="text-amber-300" />
                      Rest Until Morning
                    </span>
                    <span className="text-emerald-300 font-medium">Free</span>
                  </button>
                  <div className="pt-2 border-t border-white/10">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-2">
                      Wardrobe Outfit
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(['terracotta', 'fjord', 'obsidian'] as OutfitPreset[]).map((o) => (
                        <button
                          key={o}
                          onClick={() => {
                            handleUpdateSettings({ outfit: o });
                            showToast(`Switched outfit to ${o}.`);
                          }}
                          className={`rounded-lg border px-2 py-2 text-xs capitalize cursor-pointer ${
                            settings.outfit === o
                              ? 'border-[#e5b35c] bg-[#d99b43]/25 text-[#fff2d2] font-medium'
                              : 'border-white/12 bg-white/5 text-slate-300 hover:bg-white/12'
                          }`}
                        >
                          {o}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <button
                    onClick={() => {
                      if (engineRef.current?.spendCoins(25)) {
                        engineRef.current?.refillStamina();
                        showToast('Bought Travel Tonic — Stamina restored to 100%!');
                      } else {
                        showToast('Not enough coins. Trade a local craft below!');
                      }
                    }}
                    className="flex items-center justify-between rounded-lg border border-white/12 bg-white/8 hover:bg-white/15 px-3.5 py-2.5 text-xs text-slate-100 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Sparkles size={14} className="text-sky-300" />
                      Travel Energy Tonic (Refill Stamina)
                    </span>
                    <span className="text-[#f5c451] font-semibold">25 c</span>
                  </button>
                  <button
                    onClick={() => {
                      engineRef.current?.awardCoins(40);
                      showToast(`Sold postcard from ${hud.regionName} for +40 coins!`);
                    }}
                    className="flex items-center justify-between rounded-lg border border-white/12 bg-white/8 hover:bg-white/15 px-3.5 py-2.5 text-xs text-slate-100 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Coins size={14} className="text-emerald-300" />
                      Sell Travel Photo / Postcard
                    </span>
                    <span className="text-emerald-300 font-semibold">+40 c</span>
                  </button>
                  <button
                    onClick={() => {
                      if (engineRef.current?.spendCoins(45)) {
                        const next: OutfitPreset =
                          settings.outfit === 'terracotta'
                            ? 'fjord'
                            : settings.outfit === 'fjord'
                              ? 'obsidian'
                              : 'terracotta';
                        handleUpdateSettings({ outfit: next });
                        showToast(`Purchased local ${next} explorer jacket!`);
                      } else {
                        showToast('Need 45 coins to buy a jacket.');
                      }
                    }}
                    className="flex items-center justify-between rounded-lg border border-white/12 bg-white/8 hover:bg-white/15 px-3.5 py-2.5 text-xs text-slate-100 cursor-pointer"
                  >
                    <span>Buy Regional Explorer Jacket</span>
                    <span className="text-[#f5c451] font-semibold">45 c</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <GlobeAtlas
        open={globeOpen}
        currentLat={hud.lat}
        currentLon={hud.lon}
        headingDeg={hud.headingDeg}
        visitedIds={hud.landmarksVisited}
        hasWaterfall={currentRegionHasWaterfall}
        getLocalMap={handleGetLocalMap}
        onClose={() => setGlobeOpen(false)}
        onSelectRegion={handleSelectRegion}
        onTravelCoords={handleTravelCoords}
        onTeleportLocal={handleTeleportLocal}
        onTeleportWaterfall={handleTeleportWaterfall}
        onTeleportPeak={handleTeleportPeak}
        onResetSpawn={handleReset}
      />
    </div>
  );
}
