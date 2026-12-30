import { useCallback, useEffect, useRef, useState } from 'react';
import { GlobeAtlas } from './components/GlobeAtlas';
import { Hud } from './components/Hud';
import { MobileControls } from './components/MobileControls';
import { TerraEngine } from './game/engine';
import type { GamePhase, HudSnapshot, WorldSettings } from './game/types';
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
  drawDistance: 320,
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

  const currentRegionHasWaterfall =
    LANDMARK_REGIONS.find((r) => r.name === hud.regionName)?.hasWaterfall ?? true;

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
        onUpdateSettings={handleUpdateSettings}
      />

      <MobileControls
        visible={phase === 'playing' && settings.showMobileControls && !globeOpen}
        gliding={hud.gliding}
        onMoveVector={handleMobileMove}
        onJumpOrGlide={handleMobileJump}
        onCycleCamera={handleCycleCamera}
        onOpenGlobe={() => setGlobeOpen(true)}
      />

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
