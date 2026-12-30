import { fbm2D, lerp, ridged2D, smoothstep, warpedFbm2D } from './noise';
import type { RegionBiomeProfile } from './types';

export const EARTH_RADIUS_M = 6_371_000;
export const METERS_PER_DEG_LAT = 111_320;

export const LANDMARK_REGIONS: RegionBiomeProfile[] = [
  {
    id: 'dhaka',
    name: 'Dhaka City',
    country: 'Bangladesh',
    category: 'city',
    subtitle: 'Buriganga riverfront, rickshaws, buses, fort & bustling bazaar',
    lat: 23.8103,
    lon: 90.4125,
    seed: 109,
    baseHeight: 3.6,
    peakHeight: 16,
    roughness: 0.45,
    waterLevel: 0,
    snowLine: 180,
    treeDensity: 0.32,
    treeType: 'palm',
    grassColor: '#3f7634',
    rockColor: '#5c5851',
    sandColor: '#9e8c68',
    snowColor: '#eef2f5',
    waterDeepColor: '#1a4242',
    waterShallowColor: '#45766c',
    fogColor: '#cfcbc0',
    defaultTime: 16.5,
    defaultWeather: 'clear',
    hasWaterfall: false,
    hasAurora: false,
    hasCity: true,
    hasVillage: true,
    hasTrain: true,
    hasMonument: 'fort',
    wildlifeType: 'deer',
  },
  {
    id: 'newyork',
    name: 'New York City',
    country: 'United States',
    category: 'city',
    subtitle: 'Skyscraper avenue, metro train, taxis, harbor ship & park',
    lat: 40.7128,
    lon: -74.006,
    seed: 223,
    baseHeight: 4.0,
    peakHeight: 14,
    roughness: 0.35,
    waterLevel: 0,
    snowLine: 160,
    treeDensity: 0.28,
    treeType: 'cypress',
    grassColor: '#4c7938',
    rockColor: '#545861',
    sandColor: '#a6a094',
    snowColor: '#f2f5fa',
    waterDeepColor: '#12384f',
    waterShallowColor: '#2f6c82',
    fogColor: '#bcc9d6',
    defaultTime: 17.2,
    defaultWeather: 'clear',
    hasWaterfall: false,
    hasAurora: false,
    hasCity: true,
    hasVillage: false,
    hasTrain: true,
    hasMonument: 'tower',
    wildlifeType: 'deer',
  },
  {
    id: 'amazon',
    name: 'Amazon Rainforest',
    country: 'Brazil',
    category: 'jungle',
    subtitle: 'Dense tropical jungle, river delta, stilt village & boats',
    lat: -3.4653,
    lon: -62.2159,
    seed: 443,
    baseHeight: 3.5,
    peakHeight: 44,
    roughness: 0.72,
    waterLevel: 0,
    snowLine: 140,
    treeDensity: 1.0,
    treeType: 'palm',
    grassColor: '#2b6329',
    rockColor: '#4e4b40',
    sandColor: '#9c865b',
    snowColor: '#eef2ee',
    waterDeepColor: '#123e36',
    waterShallowColor: '#3c775c',
    fogColor: '#a8bfb2',
    defaultTime: 14.2,
    defaultWeather: 'rain',
    hasWaterfall: true,
    hasAurora: false,
    hasCity: false,
    hasVillage: true,
    hasTrain: false,
    wildlifeType: 'deer',
  },
  {
    id: 'giza',
    name: 'Giza & Nile',
    country: 'Egypt',
    category: 'historical',
    subtitle: 'Great pyramids, ancient market, camels & Nile riverboat',
    lat: 29.9792,
    lon: 31.1342,
    seed: 511,
    baseHeight: 4.0,
    peakHeight: 28,
    roughness: 0.55,
    waterLevel: 0,
    snowLine: 180,
    treeDensity: 0.22,
    treeType: 'palm',
    grassColor: '#7a8a44',
    rockColor: '#a38152',
    sandColor: '#d9b478',
    snowColor: '#f5ebd8',
    waterDeepColor: '#144c5c',
    waterShallowColor: '#38858a',
    fogColor: '#e4cca4',
    defaultTime: 16.8,
    defaultWeather: 'clear',
    hasWaterfall: false,
    hasAurora: false,
    hasCity: false,
    hasVillage: true,
    hasTrain: false,
    hasMonument: 'pyramid',
    wildlifeType: 'camel',
  },
  {
    id: 'skogafoss',
    name: 'Skógafoss Fjord',
    country: 'Iceland',
    category: 'nature',
    subtitle: 'Basalt cliffs, coastal village, waterfall & glacier sea',
    lat: 63.5321,
    lon: -19.5113,
    seed: 101,
    baseHeight: 4.5,
    peakHeight: 74,
    roughness: 1.0,
    waterLevel: 0,
    snowLine: 44,
    treeDensity: 0.45,
    treeType: 'pine',
    grassColor: '#4c6d3a',
    rockColor: '#3a4046',
    sandColor: '#4b4944',
    snowColor: '#eef4fa',
    waterDeepColor: '#0e3c4c',
    waterShallowColor: '#2d7f89',
    fogColor: '#b9cad8',
    defaultTime: 16.4,
    defaultWeather: 'mist',
    hasWaterfall: true,
    hasAurora: true,
    hasCity: false,
    hasVillage: true,
    hasTrain: false,
    wildlifeType: 'deer',
  },
  {
    id: 'lauterbrunnen',
    name: 'Alpine Village',
    country: 'Switzerland',
    category: 'village',
    subtitle: 'Swiss chalet village, mountain rail, waterfalls & peaks',
    lat: 46.5935,
    lon: 7.9091,
    seed: 207,
    baseHeight: 7.0,
    peakHeight: 96,
    roughness: 1.15,
    waterLevel: 0,
    snowLine: 36,
    treeDensity: 0.85,
    treeType: 'pine',
    grassColor: '#4e7838',
    rockColor: '#5c6168',
    sandColor: '#8d877a',
    snowColor: '#f3f7fc',
    waterDeepColor: '#124a5e',
    waterShallowColor: '#4ea2ae',
    fogColor: '#c6d6e6',
    defaultTime: 10.5,
    defaultWeather: 'clear',
    hasWaterfall: true,
    hasAurora: false,
    hasCity: false,
    hasVillage: true,
    hasTrain: true,
    wildlifeType: 'ibex',
  },
  {
    id: 'kyoto',
    name: 'Kyoto Town',
    country: 'Japan',
    category: 'town',
    subtitle: 'Historic wooden town, torii gate, market & bamboo river',
    lat: 35.0094,
    lon: 135.6668,
    seed: 673,
    baseHeight: 5.0,
    peakHeight: 58,
    roughness: 0.85,
    waterLevel: 0,
    snowLine: 72,
    treeDensity: 0.92,
    treeType: 'bamboo',
    grassColor: '#46743c',
    rockColor: '#56595b',
    sandColor: '#9e9581',
    snowColor: '#f4f6f9',
    waterDeepColor: '#16454c',
    waterShallowColor: '#498b88',
    fogColor: '#cad2d6',
    defaultTime: 8.6,
    defaultWeather: 'mist',
    hasWaterfall: true,
    hasAurora: false,
    hasCity: false,
    hasVillage: true,
    hasTrain: true,
    hasMonument: 'arch',
    wildlifeType: 'deer',
  },
  {
    id: 'santorini',
    name: 'Harbor Town',
    country: 'Greece',
    category: 'town',
    subtitle: 'Whitewashed coastal homes, seaside market & ocean ship',
    lat: 36.3932,
    lon: 25.4615,
    seed: 731,
    baseHeight: 5.2,
    peakHeight: 46,
    roughness: 0.8,
    waterLevel: 0,
    snowLine: 150,
    treeDensity: 0.35,
    treeType: 'cypress',
    grassColor: '#6f7e44',
    rockColor: '#75685d',
    sandColor: '#d0bc98',
    snowColor: '#f6f3ee',
    waterDeepColor: '#0c3f70',
    waterShallowColor: '#268ab8',
    fogColor: '#cfe0ee',
    defaultTime: 15.8,
    defaultWeather: 'clear',
    hasWaterfall: false,
    hasAurora: false,
    hasCity: false,
    hasVillage: true,
    hasTrain: false,
    hasMonument: 'arch',
    wildlifeType: 'ibex',
  },
  {
    id: 'bigsur',
    name: 'Big Sur Coast',
    country: 'California',
    category: 'nature',
    subtitle: 'Pacific bluffs, golden sea mist, highway & cypress groves',
    lat: 36.2704,
    lon: -121.8081,
    seed: 319,
    baseHeight: 5.5,
    peakHeight: 62,
    roughness: 0.9,
    waterLevel: 0,
    snowLine: 110,
    treeDensity: 0.65,
    treeType: 'cypress',
    grassColor: '#6f7c3c',
    rockColor: '#6d6256',
    sandColor: '#c2ab82',
    snowColor: '#f2f0eb',
    waterDeepColor: '#0c3554',
    waterShallowColor: '#2a7b8c',
    fogColor: '#d9ccb9',
    defaultTime: 17.6,
    defaultWeather: 'clear',
    hasWaterfall: true,
    hasAurora: false,
    hasCity: false,
    hasVillage: true,
    hasTrain: false,
    wildlifeType: 'deer',
  },
  {
    id: 'sahara',
    name: 'Ubari Oasis',
    country: 'Sahara',
    category: 'nature',
    subtitle: 'Wind-sculpted golden dunes, caravan camp & mirror lagoon',
    lat: 26.6889,
    lon: 13.4894,
    seed: 557,
    baseHeight: 4.0,
    peakHeight: 38,
    roughness: 0.58,
    waterLevel: 0,
    snowLine: 160,
    treeDensity: 0.25,
    treeType: 'palm',
    grassColor: '#8e8445',
    rockColor: '#9e744e',
    sandColor: '#d4ab73',
    snowColor: '#f3e7cf',
    waterDeepColor: '#145a63',
    waterShallowColor: '#409792',
    fogColor: '#e4cca4',
    defaultTime: 16.9,
    defaultWeather: 'clear',
    hasWaterfall: false,
    hasAurora: false,
    hasCity: false,
    hasVillage: true,
    hasTrain: false,
    wildlifeType: 'camel',
  },
  {
    id: 'patagonia',
    name: 'Torres del Paine',
    country: 'Patagonia',
    category: 'nature',
    subtitle: 'Granite towers, glacial lake & drifting snowfall',
    lat: -50.9423,
    lon: -73.4068,
    seed: 787,
    baseHeight: 6.0,
    peakHeight: 105,
    roughness: 1.25,
    waterLevel: 0,
    snowLine: 26,
    treeDensity: 0.42,
    treeType: 'pine',
    grassColor: '#5c6b3d',
    rockColor: '#4c5059',
    sandColor: '#7a7d80',
    snowColor: '#eff5fc',
    waterDeepColor: '#0e475e',
    waterShallowColor: '#3d99ad',
    fogColor: '#bcccd9',
    defaultTime: 15.0,
    defaultWeather: 'snow',
    hasWaterfall: true,
    hasAurora: true,
    hasCity: false,
    hasVillage: true,
    hasTrain: false,
    wildlifeType: 'elk',
  },
  {
    id: 'milford',
    name: 'Milford Sound',
    country: 'New Zealand',
    category: 'nature',
    subtitle: 'Mirror-calm emerald fjord, sheer rain walls & ferry ship',
    lat: -44.6414,
    lon: 167.8974,
    seed: 911,
    baseHeight: 4.5,
    peakHeight: 88,
    roughness: 1.08,
    waterLevel: 0,
    snowLine: 48,
    treeDensity: 0.88,
    treeType: 'pine',
    grassColor: '#356638',
    rockColor: '#3d454c',
    sandColor: '#5f615d',
    snowColor: '#f0f5fa',
    waterDeepColor: '#0c3742',
    waterShallowColor: '#256b73',
    fogColor: '#b5c7ce',
    defaultTime: 11.2,
    defaultWeather: 'rain',
    hasWaterfall: true,
    hasAurora: true,
    hasCity: false,
    hasVillage: true,
    hasTrain: false,
    wildlifeType: 'elk',
  },
];

export interface RiverSample {
  dist: number;
  centerX: number;
  halfWidth: number;
  inChannel: number;
  bankFactor: number;
  waterY: number;
}

export interface WaterfallAnchor {
  x: number;
  z: number;
  topY: number;
  bottomY: number;
  width: number;
  dirZ: number;
}

export class EarthWorld {
  public region: RegionBiomeProfile;
  public anchorLat: number;
  public anchorLon: number;
  public waterfall: WaterfallAnchor;

  constructor(region: RegionBiomeProfile = LANDMARK_REGIONS[0]) {
    this.region = region;
    this.anchorLat = region.lat;
    this.anchorLon = region.lon;
    this.waterfall = this.computeWaterfallAnchor(region);
  }

  public setRegion(region: RegionBiomeProfile, customLat?: number, customLon?: number): void {
    this.region = region;
    this.anchorLat = customLat ?? region.lat;
    this.anchorLon = customLon ?? region.lon;
    this.waterfall = this.computeWaterfallAnchor(region);
  }

  private computeWaterfallAnchor(r: RegionBiomeProfile): WaterfallAnchor {
    return {
      x: 0,
      z: -62,
      topY: Math.max(24, Math.min(36, r.peakHeight * 0.42)),
      bottomY: r.waterLevel,
      width: r.id === 'milford' || r.id === 'skogafoss' ? 14 : 11,
      dirZ: 1,
    };
  }

  public worldToLatLon(x: number, z: number): { lat: number; lon: number } {
    const dLat = -z / METERS_PER_DEG_LAT;
    const lat = Math.max(-89.9, Math.min(89.9, this.anchorLat + dLat));
    const metersPerDegLon = Math.max(1200, Math.cos((lat * Math.PI) / 180) * METERS_PER_DEG_LAT);
    let lon = this.anchorLon + x / metersPerDegLon;
    if (lon > 180) lon -= 360;
    if (lon < -180) lon += 360;
    return { lat, lon };
  }

  public static nearestRegion(lat: number, lon: number): RegionBiomeProfile {
    let best = LANDMARK_REGIONS[0];
    let bestDist = Infinity;
    for (const r of LANDMARK_REGIONS) {
      const dLat = lat - r.lat;
      let dLon = lon - r.lon;
      if (dLon > 180) dLon -= 360;
      if (dLon < -180) dLon += 360;
      const d = dLat * dLat + dLon * dLon * Math.cos((lat * Math.PI) / 180) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return best;
  }

  public riverAt(x: number, z: number): RiverSample {
    const wf = this.waterfall;
    const meander =
      Math.sin((z + 30) * 0.036) * 14 +
      Math.cos((z - 12) * 0.019) * 8;
    const centerX = z < wf.z ? meander * 0.15 : meander;

    const lakeGrow = smoothstep(14, 72, z);
    const plungePool = Math.exp(-((z - (wf.z + 12)) ** 2) / (15 * 15)) * 12;
    const halfWidth = 7.5 + plungePool + lakeGrow * 34;

    const dist = Math.abs(x - centerX);
    const inChannel = this.region.hasWaterfall
      ? 1 - smoothstep(halfWidth * 0.52, halfWidth, dist)
      : 1 - smoothstep(26, 48, Math.hypot(x - 10, z - 12));

    const bankFactor = this.region.hasWaterfall
      ? 1 - smoothstep(halfWidth * 0.85, halfWidth + 14, dist)
      : 1 - smoothstep(38, 62, Math.hypot(x - 10, z - 12));

    const waterY = z < wf.z ? wf.topY - 0.6 : this.region.waterLevel;
    return { dist, centerX, halfWidth, inChannel, bankFactor, waterY };
  }

  public groundHeightAt(x: number, z: number): number {
    const r = this.region;
    const s = r.seed;
    const wf = this.waterfall;

    const macro = warpedFbm2D(x * 0.0038, z * 0.0038, s);
    const ridge = ridged2D(x * 0.0075 + 3.1, z * 0.0075 - 2.4, 4, 2.15, 0.52, s + 41);
    const detail = fbm2D(x * 0.034, z * 0.034, 4, 2.05, 0.5, s + 99);
    const micro = fbm2D(x * 0.14, z * 0.14, 2, 2.0, 0.5, s + 211) * 0.3;

    let h = r.baseHeight + macro * r.peakHeight * 0.38 + ridge * r.peakHeight * 0.62 * r.roughness;
    h += detail * 3.6 * r.roughness + micro;

    if (r.hasCity) {
      // Smooth broad level urban grid + Buriganga / Hudson river harbor to the South (z > 62)
      const urbanFlat = 1 - smoothstep(140, 210, Math.hypot(x, z + 10));
      h = lerp(h, r.baseHeight, urbanFlat * 0.94);
      const riverSouth = smoothstep(54, 72, z);
      h = lerp(h, r.waterLevel - 6.8, riverSouth * 0.96);
      return h;
    }

    if (r.id === 'sahara' || r.id === 'giza') {
      const dunePhase = x * 0.05 + Math.sin(z * 0.022) * 2.0;
      const dune = (1 - Math.abs(Math.sin(dunePhase))) * 9.0;
      h = r.baseHeight + dune + fbm2D(x * 0.015, z * 0.015, 3, 2, 0.5, s + 12) * 7 + micro * 0.35;
      // Flat plateau for Great Pyramids / Oasis market
      const plazaFlat = 1 - smoothstep(58, 102, Math.hypot(x, z + 10));
      h = lerp(h, r.baseHeight + 0.5, plazaFlat * 0.94);
      const nile = smoothstep(58, 76, z);
      h = lerp(h, r.waterLevel - 5.5, nile * 0.95);
      return h;
    }

    if (r.hasWaterfall) {
      const cliffWall = smoothstep(-40, -76, z);
      const ridgeFlanks = smoothstep(22, 95, Math.abs(x));
      h = lerp(h, r.baseHeight + 2.5 + detail * 2.0 + micro * 0.5, smoothstep(75, 0, Math.abs(x)) * 0.55);

      const plateauHeight = wf.topY + 0.5 + ridge * 16 + detail * 2.2;
      const ledgeCenterMask = 1 - smoothstep(wf.width * 0.55, wf.width * 1.45, Math.abs(x - wf.x));
      const cliffBlend = smoothstep(wf.z + 5, wf.z - 5, z);
      h = lerp(h, Math.max(h, plateauHeight), cliffWall * (0.45 + ridgeFlanks * 0.55));
      h = lerp(h, wf.topY - 0.1 + detail * 0.3, cliffBlend * ledgeCenterMask);

      const canyonFrame = smoothstep(16, 52, Math.abs(x)) * smoothstep(28, -50, z);
      h += canyonFrame * (r.peakHeight * 0.42 + ridge * 14);

      if (z < wf.z - 2) {
        const upRiver = 1 - smoothstep(wf.width * 0.38, wf.width * 0.78, Math.abs(x - wf.x));
        h = lerp(h, wf.topY - 2.4, upRiver * smoothstep(wf.z - 1, wf.z - 8, z));
      }

      const rv = this.riverAt(x, z);
      if (z > wf.z - 3) {
        const riverDepth = 3.8 + smoothstep(16, 75, z) * 5.2;
        const carved = r.waterLevel - riverDepth;
        h = lerp(h, carved, rv.inChannel * smoothstep(wf.z - 3, wf.z + 4, z));
        const bankSmooth = rv.bankFactor * (1 - rv.inChannel) * smoothstep(wf.z, wf.z + 16, z);
        h = lerp(h, r.waterLevel + 1.8 + detail * 0.5, bankSmooth * 0.65);
      }

      const startDist = Math.hypot(x - 16, z - 8);
      h = lerp(h, r.waterLevel + 3.6 + detail * 0.25, (1 - smoothstep(6, 20, startDist)) * 0.85);
    } else {
      // Coastal harbor towns / open lakes
      const townFlat = 1 - smoothstep(42, 85, Math.hypot(x, z - 4));
      h = lerp(h, r.baseHeight, townFlat * 0.88);
      const harborSouth = smoothstep(48, 68, z);
      h = lerp(h, r.waterLevel - 6.0, harborSouth * 0.94);
    }

    // Vast coastal ocean south & majestic distant mountains north/east/west
    const farCoast = smoothstep(165, 340, z);
    h = lerp(h, r.waterLevel - 7.5 + detail * 2.5, farCoast * 0.8);

    const radialDist = Math.hypot(x, z);
    const farPeaks = smoothstep(260, 560, radialDist) * smoothstep(80, -160, z);
    h += farPeaks * (r.peakHeight * 0.7 + ridge * 38);

    return h;
  }

  public waterLevelAt(_x: number, _z: number): number {
    return this.region.waterLevel;
  }

  public normalAt(x: number, z: number, eps = 0.6): { x: number; y: number; z: number } {
    const hL = this.groundHeightAt(x - eps, z);
    const hR = this.groundHeightAt(x + eps, z);
    const hD = this.groundHeightAt(x, z - eps);
    const hU = this.groundHeightAt(x, z + eps);
    const nx = hL - hR;
    const ny = 2 * eps;
    const nz = hD - hU;
    const len = Math.hypot(nx, ny, nz) || 1;
    return { x: nx / len, y: ny / len, z: nz / len };
  }

  public slopeAt(x: number, z: number): number {
    const n = this.normalAt(x, z);
    return 1 - Math.max(0, n.y);
  }

  public surfaceTypeAt(x: number, z: number, y?: number): 'grass' | 'rock' | 'sand' | 'snow' | 'water' {
    const h = y ?? this.groundHeightAt(x, z);
    const wl = this.waterLevelAt(x, z);
    if (h < wl + 0.15) return 'water';
    if ((this.region.id === 'sahara' || this.region.id === 'giza') && h > wl + 1.2) return 'sand';
    if (h > this.region.snowLine) return 'snow';
    const slope = this.slopeAt(x, z);
    if (slope > 0.24) return 'rock';
    if (h < wl + 1.65) return 'sand';
    return 'grass';
  }

  public spawnPosition(): { x: number; y: number; z: number; yaw: number } {
    if (this.region.hasCity) {
      const sx = -2;
      const sz = 28;
      return { x: sx, y: this.groundHeightAt(sx, sz) + 0.08, z: sz, yaw: Math.PI };
    }
    if (this.region.id === 'giza' || this.region.id === 'santorini') {
      const sx = 0;
      const sz = 36;
      return { x: sx, y: this.groundHeightAt(sx, sz) + 0.08, z: sz, yaw: Math.PI };
    }
    const sx = this.region.hasWaterfall ? 16 : -18;
    const sz = this.region.hasWaterfall ? 8 : 24;
    const sy = Math.max(this.waterLevelAt(sx, sz) + 1.0, this.groundHeightAt(sx, sz)) + 0.05;
    const tx = this.region.hasWaterfall ? this.waterfall.x : 10;
    const tz = this.region.hasWaterfall ? this.waterfall.z : 12;
    const yaw = Math.atan2(tx - sx, tz - sz);
    return { x: sx, y: sy, z: sz, yaw };
  }
}
