export type GamePhase = 'title' | 'playing' | 'paused';

export type WeatherMode = 'auto' | 'clear' | 'mist' | 'rain' | 'snow';
export type ActiveWeather = 'clear' | 'mist' | 'rain' | 'snow';
export type ColorGradePreset = 'natural' | 'golden' | 'nordic' | 'vivid';
export type CameraMode = 'third' | 'first' | 'cine';
export type PlayerMotionState = 'idle' | 'walk' | 'sprint' | 'jump' | 'fall' | 'swim' | 'glide' | 'drive' | 'sail';
export type OutfitPreset = 'terracotta' | 'fjord' | 'obsidian';

export type RegionCategory = 'city' | 'town' | 'village' | 'historical' | 'jungle' | 'nature';
export type VehicleKind = 'car' | 'rickshaw' | 'bus' | 'boat' | 'ship';
export type InteractableKind = VehicleKind | 'home' | 'market' | 'store';

export interface RegionBiomeProfile {
  id: string;
  name: string;
  country: string;
  category: RegionCategory;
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
  hasCity: boolean;
  hasVillage: boolean;
  hasTrain: boolean;
  hasMonument?: 'pyramid' | 'fort' | 'arch' | 'tower';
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
  drawDistance: number; // meters: 220..760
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

export interface NearbyPrompt {
  id: string;
  kind: InteractableKind;
  label: string;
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
  activeVehicle: VehicleKind | null;
  nearbyPrompt: NearbyPrompt | null;
  coins: number;
  fps: number;
  engineStats: EngineStats;
}
