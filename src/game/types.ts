export type GamePhase = 'title' | 'playing' | 'paused';

export type WeatherMode = 'auto' | 'clear' | 'mist' | 'rain' | 'snow';
export type ActiveWeather = 'clear' | 'mist' | 'rain' | 'snow';
export type ColorGradePreset = 'natural' | 'golden' | 'nordic' | 'vivid';
export type CameraMode = 'third' | 'first' | 'cine';
export type PlayerMotionState = 'idle' | 'walk' | 'sprint' | 'jump' | 'fall' | 'swim' | 'glide';
export type OutfitPreset = 'terracotta' | 'fjord' | 'obsidian';

export interface RegionBiomeProfile {
  id: string;
  name: string;
  country: string;
  subtitle: string;
  lat: number;
  lon: number;
  seed: number;
  baseHeight: number;
  peakHeight: number;
  roughness: number;
  waterLevel: number;
  snowLine: number;
  treeDensity: number;
  treeType: 'pine' | 'palm' | 'bamboo' | 'cypress' | 'dead';
  grassColor: string;
  rockColor: string;
  sandColor: string;
  snowColor: string;
  waterDeepColor: string;
  waterShallowColor: string;
  fogColor: string;
  defaultTime: number;
  defaultWeather: ActiveWeather;
  hasWaterfall: boolean;
  hasAurora: boolean;
  wildlifeType: 'deer' | 'elk' | 'camel' | 'ibex';
}

export interface WorldSettings {
  weather: WeatherMode;
  timeOfDay: number;
  autoTime: boolean;
  colorGrade: ColorGradePreset;
  cameraMode: CameraMode;
  planarReflection: boolean;
  volumetricFog: boolean;
  particles: boolean;
  muted: boolean;
  // Upgraded graphics & rendering pipeline settings
  drawDistance: number; // meters: 180..520
  lodEnabled: boolean;
  worldStreaming: boolean;
  frustumCulling: boolean;
  occlusionCulling: boolean;
  backfaceCulling: boolean;
  outfit: OutfitPreset;
  showMobileControls: boolean;
}

export interface EngineStats {
  loadedChunks: number;
  visibleChunks: number;
  frustumCulled: number;
  occlusionCulled: number;
  lodHigh: number;
  lodMid: number;
  lodLow: number;
  queuedChunks: number;
}

export interface HudSnapshot {
  lat: number;
  lon: number;
  altitude: number;
  speed: number;
  headingDeg: number;
  windSpeed: number;
  windDirDeg: number;
  stamina: number;
  motionState: PlayerMotionState;
  activeWeather: ActiveWeather;
  timeOfDay: number;
  regionName: string;
  regionCountry: string;
  distanceTraveledKm: number;
  landmarksVisited: string[];
  surface: 'grass' | 'rock' | 'sand' | 'snow' | 'water';
  nearWaterfall: boolean;
  inWater: boolean;
  gliding: boolean;
  fps: number;
  engineStats: EngineStats;
}
