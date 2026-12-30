import * as THREE from 'three';
import type { InteractableKind, NearbyPrompt, VehicleKind } from './types';
import type { EarthWorld } from './world';

interface VehicleEntity {
  id: string;
  kind: VehicleKind;
  label: string;
  group: THREE.Group;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  maxSpeed: number;
  accel: number;
  turnRate: number;
  waterborne: boolean;
  halfLen: number;
  camDist: number;
  camHeight: number;
  wheels: THREE.Object3D[];
}

interface PlaceInteractable {
  id: string;
  kind: 'home' | 'market' | 'store';
  label: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

interface NpcEntity {
  group: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  x: number;
  z: number;
  minZ: number;
  maxZ: number;
  dir: 1 | -1;
  speed: number;
  phase: number;
  laneX: number;
  axis: 'z' | 'x';
  baseCoord: number;
}

interface TrainState {
  group: THREE.Group;
  cars: THREE.Object3D[];
  posX: number;
  trackZ: number;
  trackY: number;
  halfSpan: number;
  speed: number;
  dir: 1 | -1;
}

function makeBuildingTexture(
  baseHex: string,
  litHex: string,
  cols: number,
  rows: number,
  nightTint = '#2d3a4b',
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, c.width, c.height);

  // Subtle horizontal floor bands
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  const rowH = c.height / rows;
  const colW = c.width / cols;
  for (let r = 0; r < rows; r++) {
    ctx.fillRect(0, r * rowH, c.width, 3);
    for (let col = 0; col < cols; col++) {
      const lit = Math.random() > 0.36;
      const wx = col * colW + colW * 0.16;
      const wy = r * rowH + rowH * 0.22;
      const ww = colW * 0.68;
      const wh = rowH * 0.56;
      ctx.fillStyle = lit ? litHex : nightTint;
      ctx.fillRect(wx, wy, ww, wh);
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(wx, wy, ww, wh);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeSignTexture(text: string, bg: string, fg: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
  ctx.fillStyle = fg;
  ctx.font = 'bold 30px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, c.width / 2, c.height / 2 + 1);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStripedCanopyTexture(a: string, b: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const stripes = 8;
  const sw = c.width / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? a : b;
    ctx.fillRect(i * sw, 0, sw + 1, c.height);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRoadTexture(isCity: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = isCity ? '#34383e' : '#8d7a5d';
  ctx.fillRect(0, 0, c.width, c.height);

  // Grain
  for (let i = 0; i < 650; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, y, 2, 2);
  }

  if (isCity) {
    // Side curbs
    ctx.fillStyle = '#9aa0a6';
    ctx.fillRect(0, 0, 14, 256);
    ctx.fillRect(242, 0, 14, 256);
    // Dashed center lane marking
    ctx.fillStyle = '#f2c96b';
    for (let y = 12; y < 256; y += 56) {
      ctx.fillRect(124, y, 8, 30);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 8);
  return tex;
}

export class CivilizationSystem {
  public readonly root = new THREE.Group();
  private content = new THREE.Group();
  private vehicles: VehicleEntity[] = [];
  private places: PlaceInteractable[] = [];
  private npcs: NpcEntity[] = [];
  private train: TrainState | null = null;
  private lampBulbs: THREE.MeshStandardMaterial[] = [];
  private ownedTextures: THREE.Texture[] = [];

  constructor() {
    this.root.name = 'civilization-system';
    this.root.add(this.content);
  }

  public syncRegion(world: EarthWorld, isSoftwareGl: boolean): void {
    this.clearContent();
    const r = world.region;
    const shadow = !isSoftwareGl;

    const roadX = r.hasWaterfall ? -18 : 0;
    const baseZStart = r.hasCity ? -92 : -22;
    const baseZEnd = r.hasCity ? 54 : r.id === 'giza' || r.id === 'santorini' ? 50 : 32;

    // 1. Road & Sidewalks / Market Plaza
    this.buildRoadAndPlaza(world, roadX, baseZStart, baseZEnd, r.hasCity, shadow);

    // 2. Street Lamps along road/plaza
    this.buildStreetLamps(world, roadX, baseZStart + 10, baseZEnd - 6, r.hasCity ? 18 : 16);

    // 3. City Skyscrapers (New York City / Dhaka City)
    if (r.hasCity) {
      this.buildCitySkyline(world, r.id === 'newyork', shadow);
    }

    // 4. Village / Town Houses & Stilt Huts
    if (r.hasVillage) {
      this.buildVillageHouses(world, roadX, shadow);
    }

    // 5. Interactable Home near spawn
    const homeX = r.hasCity ? -18 : r.hasWaterfall ? 27 : -22;
    const homeZ = r.hasCity ? 20 : r.hasWaterfall ? 16 : 22;
    this.buildHome(world, homeX, homeZ, r.hasCity ? Math.PI / 2 : -Math.PI * 0.65, shadow);

    // 6. Bazaar / Market & Store Stalls
    const marketX = r.hasCity ? 16 : r.hasWaterfall ? 24 : 18;
    const marketZ = r.hasCity ? 18 : r.hasWaterfall ? 4 : 14;
    this.buildMarketAndStore(world, marketX, marketZ, shadow, r.id === 'dhaka');

    // 7. Historical Monuments
    if (r.hasMonument === 'pyramid') {
      this.buildPyramids(world, shadow);
    } else if (r.hasMonument === 'fort') {
      this.buildDhakaFort(world, shadow);
    } else if (r.hasMonument === 'arch') {
      this.buildMonumentArch(world, r.id === 'kyoto', shadow);
    } else if (r.hasMonument === 'tower') {
      this.buildObservationTower(world, shadow);
    }

    // 8. Pier / Dock extending into south river/harbor + Riverfront Boats & Ship
    const hasOpenWater = r.hasCity || r.id === 'giza' || r.id === 'santorini' || r.id === 'sahara' || !r.hasWaterfall;
    const pierX = r.hasCity ? 4 : r.id === 'giza' ? 8 : 6;
    const pierZStart = r.hasCity ? 49 : 46;
    if (hasOpenWater) {
      this.buildPier(world, pierX, pierZStart, 22, shadow);
    }

    // 9. Functional Drivable & Sailable Vehicles
    this.spawnVehicles(world, roadX, pierX, hasOpenWater, shadow);

    // 10. Animated Express Train
    if (r.hasTrain) {
      this.buildTrain(world, shadow);
    }

    // 11. Articulated Walking NPCs
    this.spawnNpcs(world, roadX, baseZStart, baseZEnd, r.hasCity ? 20 : 12);
  }

  private buildRoadAndPlaza(
    world: EarthWorld,
    roadX: number,
    zStart: number,
    zEnd: number,
    isCity: boolean,
    shadow: boolean,
  ): void {
    const len = zEnd - zStart;
    const width = isCity ? 12.5 : 6.8;
    const tex = makeRoadTexture(isCity);
    this.ownedTextures.push(tex);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: isCity ? 0.86 : 0.94,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const roadY = world.groundHeightAt(roadX, (zStart + zEnd) * 0.5) + 0.08;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(width, len), mat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(roadX, roadY, (zStart + zEnd) * 0.5);
    road.receiveShadow = shadow;
    this.content.add(road);

    // Cross boulevard in cities
    if (isCity) {
      const cross = new THREE.Mesh(new THREE.PlaneGeometry(110, 10), mat);
      cross.rotation.x = -Math.PI / 2;
      cross.position.set(0, roadY + 0.01, 2);
      cross.receiveShadow = shadow;
      this.content.add(cross);

      // Raised concrete sidewalks flanking main avenue
      const walkMat = new THREE.MeshStandardMaterial({ color: '#9ea2a6', roughness: 0.9 });
      for (const side of [-1, 1]) {
        const sw = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.24, len), walkMat);
        sw.position.set(roadX + side * (width * 0.5 + 1.7), roadY - 0.02, (zStart + zEnd) * 0.5);
        sw.receiveShadow = shadow;
        this.content.add(sw);
      }

      // Riverfront promenade / ghat terrace
      const prom = new THREE.Mesh(new THREE.BoxGeometry(120, 0.5, 6), walkMat);
      prom.position.set(0, roadY - 0.05, 51.5);
      prom.receiveShadow = shadow;
      this.content.add(prom);
    }
  }

  private buildStreetLamps(
    world: EarthWorld,
    roadX: number,
    zStart: number,
    zEnd: number,
    step: number,
  ): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: '#2b323b', roughness: 0.55, metalness: 0.72 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#ffe5a8',
      emissive: '#ffbe66',
      emissiveIntensity: 0.4,
      roughness: 0.25,
    });
    this.lampBulbs.push(bulbMat);
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 6.2, 8);
    const armGeo = new THREE.BoxGeometry(1.1, 0.12, 0.12);
    const bulbGeo = new THREE.SphereGeometry(0.26, 8, 8);
    const offset = world.region.hasCity ? 7.6 : 4.2;

    for (let z = zStart; z <= zEnd; z += step) {
      for (const side of [-1, 1]) {
        const x = roadX + side * offset;
        const y = world.groundHeightAt(x, z);
        if (y < world.waterLevelAt(x, z) + 0.4) continue;
        const g = new THREE.Group();
        g.position.set(x, y, z);
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.y = 3.1;
        g.add(pole);
        const arm = new THREE.Mesh(armGeo, poleMat);
        arm.position.set(-side * 0.45, 6.1, 0);
        g.add(arm);
        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.position.set(-side * 0.9, 5.95, 0);
        g.add(bulb);
        this.content.add(g);
      }
    }
  }

  private buildCitySkyline(world: EarthWorld, isNyc: boolean, shadow: boolean): void {
    const palettes = isNyc
      ? [
          { wall: '#4d6580', lit: '#fff0c4', night: '#223347' },
          { wall: '#667584', lit: '#d8eaff', night: '#293542' },
          { wall: '#8f8478', lit: '#ffe6b5', night: '#38322c' },
          { wall: '#3e5469', lit: '#ffe8a8', night: '#1f2c38' },
        ]
      : [
          { wall: '#c7a48a', lit: '#ffe8b0', night: '#4a3d35' },
          { wall: '#88a6a4', lit: '#fff2cc', night: '#314242' },
          { wall: '#b8947b', lit: '#ffe09e', night: '#463830' },
          { wall: '#9ea8b0', lit: '#e8f4ff', night: '#363c42' },
        ];

    const materials = palettes.map((p) => {
      const tex = makeBuildingTexture(p.wall, p.lit, isNyc ? 6 : 5, isNyc ? 16 : 10, p.night);
      this.ownedTextures.push(tex);
      return new THREE.MeshStandardMaterial({
        map: tex,
        roughness: isNyc ? 0.36 : 0.72,
        metalness: isNyc ? 0.48 : 0.1,
      });
    });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#454a52', roughness: 0.85, metalness: 0.3 });

    const slots: Array<{ x: number; z: number; w: number; d: number; h: number; m: number }> = [
      // Left avenue blocks
      { x: -24, z: -8, w: 14, d: 14, h: isNyc ? 48 : 26, m: 0 },
      { x: -26, z: -28, w: 16, d: 14, h: isNyc ? 64 : 34, m: 1 },
      { x: -25, z: -50, w: 15, d: 15, h: isNyc ? 56 : 29, m: 2 },
      { x: -27, z: -72, w: 16, d: 16, h: isNyc ? 72 : 36, m: 3 },
      { x: -48, z: -18, w: 16, d: 18, h: isNyc ? 58 : 30, m: 3 },
      { x: -48, z: -44, w: 17, d: 16, h: isNyc ? 66 : 32, m: 0 },
      { x: -50, z: 22, w: 15, d: 14, h: isNyc ? 38 : 20, m: 2 },
      // Right avenue blocks
      { x: 24, z: -14, w: 15, d: 15, h: isNyc ? 52 : 28, m: 1 },
      { x: 26, z: -34, w: 16, d: 15, h: isNyc ? 76 : 35, m: 0 },
      { x: 26, z: -56, w: 15, d: 16, h: isNyc ? 62 : 27, m: 3 },
      { x: 26, z: -78, w: 17, d: 15, h: isNyc ? 82 : 38, m: 2 },
      { x: 48, z: -12, w: 16, d: 17, h: isNyc ? 44 : 24, m: 2 },
      { x: 48, z: -36, w: 16, d: 16, h: isNyc ? 68 : 31, m: 1 },
      { x: 46, z: 20, w: 15, d: 14, h: isNyc ? 40 : 21, m: 0 },
      // Outer horizon skyline rings
      { x: -72, z: -26, w: 18, d: 18, h: isNyc ? 84 : 38, m: 2 },
      { x: 74, z: -24, w: 18, d: 18, h: isNyc ? 78 : 36, m: 3 },
      { x: -64, z: -64, w: 18, d: 18, h: isNyc ? 90 : 42, m: 1 },
      { x: 64, z: -66, w: 18, d: 18, h: isNyc ? 86 : 40, m: 0 },
    ];

    for (const s of slots) {
      // Keep clear of Dhaka Fort on the west side
      if (!isNyc && s.x < -36 && s.z > 6 && s.z < 36) continue;
      const gy = world.groundHeightAt(s.x, s.z);
      const b = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, s.d), materials[s.m]);
      b.position.set(s.x, gy + s.h * 0.5 - 0.3, s.z);
      b.castShadow = shadow;
      b.receiveShadow = shadow;
      this.content.add(b);

      // Rooftop setback & spire/AC unit
      const cap = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.65, 2.8, s.d * 0.65), roofMat);
      cap.position.set(s.x, gy + s.h + 1.1, s.z);
      this.content.add(cap);
      if (s.h > 55) {
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.45, 14, 8), roofMat);
        spire.position.set(s.x, gy + s.h + 9.2, s.z);
        this.content.add(spire);
      }
    }
  }

  private buildVillageHouses(world: EarthWorld, roadX: number, shadow: boolean): void {
    const r = world.region;
    const isGreek = r.id === 'santorini';
    const isJapan = r.id === 'kyoto';
    const isJungle = r.id === 'amazon';
    const isDesert = r.id === 'giza' || r.id === 'sahara';

    const wallColor = isGreek ? '#f2f4f7' : isJapan ? '#d9cdb8' : isJungle ? '#8b6a48' : isDesert ? '#d6b487' : '#d8c5a8';
    const roofColor = isGreek ? '#1d6fa5' : isJapan ? '#353a42' : isJungle ? '#7d6c38' : isDesert ? '#c5a06e' : '#8a3f2f';

    const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.82 });
    const roofMat = new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.72 });
    const woodMat = new THREE.MeshStandardMaterial({ color: '#5c402a', roughness: 0.88 });
    const winMat = new THREE.MeshStandardMaterial({
      color: '#ffdf9a',
      emissive: '#ffb84d',
      emissiveIntensity: 0.35,
      roughness: 0.25,
    });
    this.lampBulbs.push(winMat);

    const coords = r.hasCity
      ? [
          { x: -64, z: 32, rot: 0.2 },
          { x: -72, z: 24, rot: 0.5 },
          { x: 64, z: 30, rot: -0.3 },
          { x: 74, z: 20, rot: -0.6 },
        ]
      : [
          { x: roadX - 13, z: -4, rot: Math.PI / 2 },
          { x: roadX - 14, z: 12, rot: Math.PI / 2 },
          { x: roadX + 12, z: -8, rot: -Math.PI / 2 },
          { x: roadX + 13, z: 18, rot: -Math.PI / 2 },
          { x: roadX - 24, z: 6, rot: 0.4 },
          { x: roadX + 26, z: 4, rot: -0.35 },
        ];

    for (const c of coords) {
      const gy = world.groundHeightAt(c.x, c.z);
      if (gy < world.waterLevelAt(c.x, c.z) + 0.5) continue;
      const g = new THREE.Group();
      g.position.set(c.x, gy, c.z);
      g.rotation.y = c.rot;

      const lift = isJungle ? 1.5 : 0;
      if (isJungle) {
        for (const sx of [-2.4, 2.4]) {
          for (const sz of [-1.8, 1.8]) {
            const stilt = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.8, 6), woodMat);
            stilt.position.set(sx, 0.75, sz);
            g.add(stilt);
          }
        }
      }

      const body = new THREE.Mesh(new THREE.BoxGeometry(6.2, 4.2, 5.0), wallMat);
      body.position.y = 2.1 + lift;
      body.castShadow = shadow;
      body.receiveShadow = shadow;
      g.add(body);

      if (isGreek) {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(2.1, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), roofMat);
        dome.position.y = 4.2 + lift;
        g.add(dome);
      } else if (isDesert) {
        const parapet = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.55, 5.3), roofMat);
        parapet.position.y = 4.45 + lift;
        g.add(parapet);
      } else {
        const roof = new THREE.Mesh(new THREE.ConeGeometry(5.1, 2.8, 4), roofMat);
        roof.rotation.y = Math.PI / 4;
        roof.position.y = 5.5 + lift;
        roof.castShadow = shadow;
        g.add(roof);
      }

      const door = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.1, 0.12), woodMat);
      door.position.set(0, 1.05 + lift, 2.52);
      g.add(door);

      for (const wx of [-1.8, 1.8]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 0.12), winMat);
        win.position.set(wx, 2.4 + lift, 2.52);
        g.add(win);
      }

      this.content.add(g);
    }
  }

  private buildHome(
    world: EarthWorld,
    x: number,
    z: number,
    rotY: number,
    shadow: boolean,
  ): void {
    const gy = world.groundHeightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, gy, z);
    g.rotation.y = rotY;

    const wallMat = new THREE.MeshStandardMaterial({ color: '#e6d8be', roughness: 0.78 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#2b5e54', roughness: 0.65 });
    const woodMat = new THREE.MeshStandardMaterial({ color: '#6b492d', roughness: 0.85 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: '#ffe8ad',
      emissive: '#ffaa3b',
      emissiveIntensity: 0.8,
    });
    this.lampBulbs.push(lampMat);

    // Porch deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.36, 7.6), woodMat);
    deck.position.y = 0.18;
    deck.receiveShadow = shadow;
    g.add(deck);

    // Main body
    const body = new THREE.Mesh(new THREE.BoxGeometry(7.2, 4.5, 5.4), wallMat);
    body.position.set(0, 2.5, -0.5);
    body.castShadow = shadow;
    body.receiveShadow = shadow;
    g.add(body);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(6.0, 3.1, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(0, 6.2, -0.5);
    roof.castShadow = shadow;
    g.add(roof);

    // Chimney
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.2, 0.9), new THREE.MeshStandardMaterial({ color: '#7a5a4e', roughness: 0.9 }));
    chim.position.set(2.0, 6.8, -1.3);
    g.add(chim);

    // Warm door + sign
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.3, 0.15), woodMat);
    door.position.set(0, 1.4, 2.24);
    g.add(door);

    const signTex = makeSignTexture('MY HOME', '#1c3b36', '#f7ecd3', '#e0a94d');
    this.ownedTextures.push(signTex);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.65), new THREE.MeshBasicMaterial({ map: signTex }));
    sign.position.set(0, 3.65, 2.28);
    g.add(sign);

    const porchLight = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), lampMat);
    porchLight.position.set(1.25, 2.4, 2.65);
    g.add(porchLight);

    this.content.add(g);
    this.places.push({ id: 'player-home', kind: 'home', label: 'Enter Home', x, y: gy, z, radius: 6.8 });
  }

  private buildMarketAndStore(
    world: EarthWorld,
    x: number,
    z: number,
    shadow: boolean,
    isBazaar: boolean,
  ): void {
    const gy = world.groundHeightAt(x, z);

    // Market Stalls
    const stallGroup = new THREE.Group();
    stallGroup.position.set(x, gy, z);
    const canopyTexA = makeStripedCanopyTexture(isBazaar ? '#d13d2e' : '#2a6f97', '#faf3e6');
    const canopyTexB = makeStripedCanopyTexture('#d99b43', '#faf3e6');
    this.ownedTextures.push(canopyTexA, canopyTexB);
    const woodMat = new THREE.MeshStandardMaterial({ color: '#6b4d32', roughness: 0.9 });

    for (let i = 0; i < 2; i++) {
      const sg = new THREE.Group();
      sg.position.set(0, 0, i * 6.2 - 3.1);
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 0.22, 4.4),
        new THREE.MeshStandardMaterial({ map: i === 0 ? canopyTexA : canopyTexB, roughness: 0.72 }),
      );
      canopy.position.set(0, 3.1, 0);
      canopy.rotation.z = -0.14;
      canopy.castShadow = shadow;
      sg.add(canopy);
      for (const px of [-1.8, 1.8]) {
        for (const pz of [-1.8, 1.8]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.1, 6), woodMat);
          post.position.set(px, 1.55, pz);
          sg.add(post);
        }
      }
      const counter = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.0, 3.8), woodMat);
      counter.position.set(-0.6, 0.5, 0);
      sg.add(counter);

      // Produce crates
      const crateColors = ['#e0533c', '#f0b843', '#5fa856'];
      crateColors.forEach((col, ci) => {
        const cr = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 0.95), new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 }));
        cr.position.set(-0.6, 1.28, (ci - 1) * 1.15);
        sg.add(cr);
      });
      stallGroup.add(sg);
    }

    const marketSignTex = makeSignTexture(isBazaar ? 'BAZAAR' : 'MARKET', '#5a1e1a', '#fff3dc', '#f0b843');
    this.ownedTextures.push(marketSignTex);
    const mSign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85), new THREE.MeshBasicMaterial({ map: marketSignTex, side: THREE.DoubleSide }));
    mSign.position.set(0, 4.1, 0);
    mSign.rotation.y = -Math.PI / 2;
    stallGroup.add(mSign);
    this.content.add(stallGroup);
    this.places.push({
      id: 'local-market',
      kind: 'market',
      label: isBazaar ? 'Visit Bazaar' : 'Visit Market',
      x,
      y: gy,
      z,
      radius: 7.2,
    });

    // Corner Store building beside market
    const sx = x + 1.5;
    const sz = z + 11.5;
    const sy = world.groundHeightAt(sx, sz);
    const store = new THREE.Group();
    store.position.set(sx, sy, sz);
    store.rotation.y = -Math.PI / 2;
    const storeWall = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 4.8, 5.8),
      new THREE.MeshStandardMaterial({ color: '#e3e8ed', roughness: 0.65 }),
    );
    storeWall.position.y = 2.4;
    storeWall.castShadow = shadow;
    store.add(storeWall);
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 2.2, 0.14),
      new THREE.MeshStandardMaterial({ color: '#8bd3f0', roughness: 0.12, metalness: 0.4, emissive: '#62b1cf', emissiveIntensity: 0.25 }),
    );
    glass.position.set(0, 1.5, 2.94);
    store.add(glass);
    const sTex = makeSignTexture('STORE', '#16354d', '#fff6e0', '#58b7e8');
    this.ownedTextures.push(sTex);
    const sSign = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 0.92), new THREE.MeshBasicMaterial({ map: sTex }));
    sSign.position.set(0, 3.8, 2.96);
    store.add(sSign);
    this.content.add(store);
    this.places.push({ id: 'corner-store', kind: 'store', label: 'Open Store', x: sx, y: sy, z: sz, radius: 6.8 });
  }

  private buildPyramids(world: EarthWorld, shadow: boolean): void {
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#d4ad6e', roughness: 0.92 });
    const configs = [
      { x: 0, z: -48, r: 34, h: 42 },
      { x: -58, z: -62, r: 24, h: 30 },
      { x: 56, z: -66, r: 18, h: 22 },
    ];
    for (const c of configs) {
      const gy = world.groundHeightAt(c.x, c.z);
      const pyr = new THREE.Mesh(new THREE.ConeGeometry(c.r, c.h, 4), stoneMat);
      pyr.rotation.y = Math.PI / 4;
      pyr.position.set(c.x, gy + c.h * 0.5 - 1.2, c.z);
      pyr.castShadow = shadow;
      pyr.receiveShadow = shadow;
      this.content.add(pyr);
    }
    // Flanking obelisks
    const obMat = new THREE.MeshStandardMaterial({ color: '#b58d58', roughness: 0.78 });
    for (const ox of [-16, 16]) {
      const oy = world.groundHeightAt(ox, -6);
      const ob = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.15, 14, 4), obMat);
      ob.position.set(ox, oy + 7, -6);
      this.content.add(ob);
    }
  }

  private buildDhakaFort(world: EarthWorld, shadow: boolean): void {
    const fx = -52;
    const fz = 22;
    const gy = world.groundHeightAt(fx, fz);
    const g = new THREE.Group();
    g.position.set(fx, gy, fz);
    const brickMat = new THREE.MeshStandardMaterial({ color: '#a84f3c', roughness: 0.88 });
    const domeMat = new THREE.MeshStandardMaterial({ color: '#f0ece4', roughness: 0.45 });

    const base = new THREE.Mesh(new THREE.BoxGeometry(22, 6.2, 16), brickMat);
    base.position.y = 3.1;
    base.castShadow = shadow;
    g.add(base);

    // Corner bastions
    for (const bx of [-11, 11]) {
      for (const bz of [-8, 8]) {
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.9, 8.2, 12), brickMat);
        tower.position.set(bx, 4.1, bz);
        tower.castShadow = shadow;
        g.add(tower);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
        cap.position.set(bx, 8.2, bz);
        g.add(cap);
      }
    }
    // Central grand dome
    const centerDome = new THREE.Mesh(new THREE.SphereGeometry(4.4, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
    centerDome.position.y = 6.2;
    g.add(centerDome);
    const archDark = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.8, 0.3), new THREE.MeshStandardMaterial({ color: '#2b1b16' }));
    archDark.position.set(11.05, 2.0, 0);
    archDark.rotation.y = Math.PI / 2;
    g.add(archDark);
    this.content.add(g);
  }

  private buildMonumentArch(world: EarthWorld, isTorii: boolean, shadow: boolean): void {
    const ax = 0;
    const az = -14;
    const gy = world.groundHeightAt(ax, az);
    const g = new THREE.Group();
    g.position.set(ax, gy, az);
    const mat = new THREE.MeshStandardMaterial({
      color: isTorii ? '#c83124' : '#e6e2da',
      roughness: 0.45,
    });
    for (const px of [-4.2, 4.2]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 8.6, 10), mat);
      p.position.set(px, 4.3, 0);
      p.castShadow = shadow;
      g.add(p);
    }
    const lintelTop = new THREE.Mesh(new THREE.BoxGeometry(12.4, 0.85, 1.2), mat);
    lintelTop.position.y = 8.4;
    lintelTop.castShadow = shadow;
    g.add(lintelTop);
    const lintelSub = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.55, 0.75), mat);
    lintelSub.position.y = 6.9;
    g.add(lintelSub);
    this.content.add(g);
  }

  private buildObservationTower(world: EarthWorld, shadow: boolean): void {
    const tx = 0;
    const tz = -52;
    const gy = world.groundHeightAt(tx, tz);
    const mat = new THREE.MeshStandardMaterial({ color: '#b7c4d0', roughness: 0.34, metalness: 0.65 });
    const g = new THREE.Group();
    g.position.set(tx, gy, tz);
    const base = new THREE.Mesh(new THREE.BoxGeometry(18, 22, 18), mat);
    base.position.y = 11;
    base.castShadow = shadow;
    g.add(base);
    const mid = new THREE.Mesh(new THREE.BoxGeometry(12, 48, 12), mat);
    mid.position.y = 46;
    mid.castShadow = shadow;
    g.add(mid);
    const top = new THREE.Mesh(new THREE.BoxGeometry(7.2, 22, 7.2), mat);
    top.position.y = 81;
    g.add(top);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 1.2, 24, 10), mat);
    spire.position.y = 104;
    g.add(spire);
    this.content.add(g);
  }

  private buildPier(world: EarthWorld, x: number, zStart: number, len: number, shadow: boolean): void {
    const woodMat = new THREE.MeshStandardMaterial({ color: '#6e5034', roughness: 0.88 });
    const deckY = world.waterLevelAt(x, zStart + len) + 1.05;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.35, len), woodMat);
    deck.position.set(x, deckY, zStart + len * 0.5);
    deck.castShadow = shadow;
    deck.receiveShadow = shadow;
    this.content.add(deck);

    for (let z = zStart + 2; z <= zStart + len; z += 5) {
      for (const sx of [-2.4, 2.4]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 6.2, 8), woodMat);
        post.position.set(x + sx, deckY - 2.3, z);
        this.content.add(post);
      }
    }
  }

  private createVehicleMesh(kind: VehicleKind, isNyc: boolean, shadow: boolean): { group: THREE.Group; wheels: THREE.Object3D[] } {
    const g = new THREE.Group();
    const wheels: THREE.Object3D[] = [];
    const darkMat = new THREE.MeshStandardMaterial({ color: '#1f242b', roughness: 0.85 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#8ad0f0', roughness: 0.14, metalness: 0.55 });
    const headMat = new THREE.MeshStandardMaterial({ color: '#fff3c4', emissive: '#ffde8a', emissiveIntensity: 0.9 });
    const tailMat = new THREE.MeshStandardMaterial({ color: '#ff3b30', emissive: '#d62828', emissiveIntensity: 0.7 });
    this.lampBulbs.push(headMat, tailMat);

    const addWheel = (x: number, y: number, z: number, r: number, w: number) => {
      const wg = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 12), darkMat);
      wg.rotation.z = Math.PI / 2;
      wg.position.set(x, y, z);
      g.add(wg);
      wheels.push(wg);
    };

    if (kind === 'car') {
      const bodyCol = isNyc ? '#f2b705' : '#2660a4';
      const bodyMat = new THREE.MeshStandardMaterial({ color: bodyCol, roughness: 0.32, metalness: 0.45 });
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.68, 4.3), bodyMat);
      chassis.position.y = 0.66;
      chassis.castShadow = shadow;
      g.add(chassis);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.65, 2.2), bodyMat);
      cabin.position.set(0, 1.28, -0.15);
      cabin.castShadow = shadow;
      g.add(cabin);
      const wind = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.5, 2.26), glassMat);
      wind.position.set(0, 1.28, -0.15);
      g.add(wind);
      for (const sx of [-0.7, 0.7]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.1), headMat);
        hl.position.set(sx, 0.72, 2.16);
        g.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.1), tailMat);
        tl.position.set(sx, 0.72, -2.16);
        g.add(tl);
      }
      addWheel(-1.02, 0.38, 1.32, 0.38, 0.28);
      addWheel(1.02, 0.38, 1.32, 0.38, 0.28);
      addWheel(-1.02, 0.38, -1.32, 0.38, 0.28);
      addWheel(1.02, 0.38, -1.32, 0.38, 0.28);
    } else if (kind === 'rickshaw') {
      // Classic colorful Dhaka rickshaw
      const frameMat = new THREE.MeshStandardMaterial({ color: '#1b998b', roughness: 0.45, metalness: 0.35 });
      const hoodMat = new THREE.MeshStandardMaterial({ color: '#e63946', roughness: 0.55 });
      const trimMat = new THREE.MeshStandardMaterial({ color: '#f4c95d', roughness: 0.4, metalness: 0.4 });
      const bed = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.32, 1.65), frameMat);
      bed.position.set(0, 0.62, -0.35);
      bed.castShadow = shadow;
      g.add(bed);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.45, 0.65), trimMat);
      seat.position.set(0, 0.96, -0.58);
      g.add(seat);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.85, 1.25), hoodMat);
      canopy.position.set(0, 1.52, -0.55);
      canopy.castShadow = shadow;
      g.add(canopy);
      const frontBar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.95, 0.9), trimMat);
      frontBar.position.set(0, 0.88, 0.72);
      g.add(frontBar);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), headMat);
      lamp.position.set(0, 1.15, 1.18);
      g.add(lamp);
      addWheel(0, 0.42, 0.96, 0.42, 0.12);
      addWheel(-0.76, 0.46, -0.45, 0.46, 0.12);
      addWheel(0.76, 0.46, -0.45, 0.46, 0.12);
    } else if (kind === 'bus') {
      const busMat = new THREE.MeshStandardMaterial({ color: isNyc ? '#2563eb' : '#d65a31', roughness: 0.42, metalness: 0.25 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.65, 2.55, 8.2), busMat);
      body.position.y = 1.65;
      body.castShadow = shadow;
      g.add(body);
      const winBand = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.95, 7.2), glassMat);
      winBand.position.set(0, 2.02, 0.15);
      g.add(winBand);
      const ac = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.35, 2.8), new THREE.MeshStandardMaterial({ color: '#e5e7eb', roughness: 0.6 }));
      ac.position.set(0, 3.08, -0.6);
      g.add(ac);
      for (const sx of [-0.9, 0.9]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.22, 0.1), headMat);
        hl.position.set(sx, 0.85, 4.12);
        g.add(hl);
      }
      addWheel(-1.32, 0.52, 2.6, 0.52, 0.36);
      addWheel(1.32, 0.52, 2.6, 0.52, 0.36);
      addWheel(-1.32, 0.52, -2.5, 0.52, 0.36);
      addWheel(1.32, 0.52, -2.5, 0.52, 0.36);
    } else if (kind === 'boat') {
      const hullMat = new THREE.MeshStandardMaterial({ color: '#f5f2eb', roughness: 0.35, metalness: 0.1 });
      const stripeMat = new THREE.MeshStandardMaterial({ color: '#c84b31', roughness: 0.45 });
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.72, 5.8), hullMat);
      hull.position.y = 0.25;
      hull.castShadow = shadow;
      g.add(hull);
      const bow = new THREE.Mesh(new THREE.ConeGeometry(1.62, 2.2, 4), hullMat);
      bow.rotation.x = Math.PI / 2;
      bow.rotation.y = Math.PI / 4;
      bow.position.set(0, 0.28, 3.9);
      g.add(bow);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.18, 5.8), stripeMat);
      trim.position.y = 0.5;
      g.add(trim);
      const screen = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.55, 0.9), glassMat);
      screen.position.set(0, 0.9, 1.0);
      g.add(screen);
      const motor = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.8, 0.65), darkMat);
      motor.position.set(0, 0.5, -3.1);
      g.add(motor);
    } else {
      // Grand passenger/cargo ship
      const hullMat = new THREE.MeshStandardMaterial({ color: '#1f364d', roughness: 0.55, metalness: 0.25 });
      const deckMat = new THREE.MeshStandardMaterial({ color: '#f2f0eb', roughness: 0.5 });
      const stackMat = new THREE.MeshStandardMaterial({ color: '#d9534f', roughness: 0.45 });
      const hull = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.4, 18.0), hullMat);
      hull.position.y = 0.8;
      hull.castShadow = shadow;
      g.add(hull);
      const deck1 = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.9, 11.5), deckMat);
      deck1.position.set(0, 2.85, -1.0);
      g.add(deck1);
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.7, 4.6), deckMat);
      bridge.position.set(0, 4.55, 1.2);
      g.add(bridge);
      const bridgeGlass = new THREE.Mesh(new THREE.BoxGeometry(4.08, 0.65, 2.8), glassMat);
      bridgeGlass.position.set(0, 4.8, 1.85);
      g.add(bridgeGlass);
      for (const sz of [-1.2, -3.4]) {
        const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.62, 2.6, 10), stackMat);
        stack.position.set(0, 5.1, sz);
        g.add(stack);
      }
    }

    return { group: g, wheels };
  }

  private spawnVehicles(
    world: EarthWorld,
    roadX: number,
    pierX: number,
    hasOpenWater: boolean,
    shadow: boolean,
  ): void {
    const r = world.region;
    const isNyc = r.id === 'newyork';
    const addLand = (id: string, kind: VehicleKind, label: string, x: number, z: number, yaw: number, maxSpeed: number, camDist: number, camHeight: number) => {
      const y = world.groundHeightAt(x, z);
      if (y < world.waterLevelAt(x, z) + 0.35) return;
      const built = this.createVehicleMesh(kind, isNyc, shadow);
      built.group.position.set(x, y, z);
      built.group.rotation.y = yaw;
      this.content.add(built.group);
      this.vehicles.push({
        id,
        kind,
        label,
        group: built.group,
        x,
        y,
        z,
        yaw,
        speed: 0,
        maxSpeed,
        accel: kind === 'car' ? 16 : kind === 'bus' ? 10 : 8,
        turnRate: kind === 'rickshaw' ? 2.4 : kind === 'bus' ? 1.45 : 1.9,
        waterborne: false,
        halfLen: kind === 'bus' ? 4.2 : 2.1,
        camDist,
        camHeight,
        wheels: built.wheels,
      });
    };

    addLand('city-car', 'car', isNyc ? 'Drive Taxi' : 'Drive Car', roadX - 3.2, r.hasCity ? 18 : 22, Math.PI, 28, 10.5, 3.2);
    addLand('street-rickshaw', 'rickshaw', 'Ride Rickshaw', roadX + 3.2, r.hasCity ? 24 : 16, Math.PI, 12, 7.6, 2.5);
    if (r.hasCity || r.id === 'kyoto' || r.id === 'lauterbrunnen') {
      addLand('city-bus', 'bus', 'Drive Bus', roadX + 3.0, 2, Math.PI, 20, 14.5, 4.8);
    }

    if (hasOpenWater) {
      const waterY = world.waterLevelAt(pierX, 74);
      const boat = this.createVehicleMesh('boat', isNyc, shadow);
      boat.group.position.set(pierX - 5.2, waterY, 69);
      boat.group.rotation.y = 0;
      this.content.add(boat.group);
      this.vehicles.push({
        id: 'river-boat',
        kind: 'boat',
        label: 'Sail Boat',
        group: boat.group,
        x: pierX - 5.2,
        y: waterY,
        z: 69,
        yaw: 0,
        speed: 0,
        maxSpeed: 20,
        accel: 10,
        turnRate: 1.5,
        waterborne: true,
        halfLen: 3.2,
        camDist: 12,
        camHeight: 3.6,
        wheels: [],
      });

      const ship = this.createVehicleMesh('ship', isNyc, shadow);
      ship.group.position.set(pierX + 12.5, waterY, 82);
      ship.group.rotation.y = Math.PI * 0.5;
      this.content.add(ship.group);
      this.vehicles.push({
        id: 'harbor-ship',
        kind: 'ship',
        label: 'Captain Ship',
        group: ship.group,
        x: pierX + 12.5,
        y: waterY,
        z: 82,
        yaw: Math.PI * 0.5,
        speed: 0,
        maxSpeed: 15,
        accel: 5.5,
        turnRate: 0.72,
        waterborne: true,
        halfLen: 9.0,
        camDist: 24,
        camHeight: 8.5,
        wheels: [],
      });
    }
  }

  private buildTrain(world: EarthWorld, shadow: boolean): void {
    const trackZ = world.region.hasCity ? 41 : 28;
    const trackY = world.groundHeightAt(0, trackZ) + 0.14;
    const halfSpan = 165;

    // Steel rails & sleepers
    const railMat = new THREE.MeshStandardMaterial({ color: '#8f98a3', roughness: 0.35, metalness: 0.85 });
    const tieMat = new THREE.MeshStandardMaterial({ color: '#4d3b2b', roughness: 0.92 });
    for (const rz of [-1.05, 1.05]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(halfSpan * 2, 0.18, 0.18), railMat);
      rail.position.set(0, trackY + 0.1, trackZ + rz);
      this.content.add(rail);
    }
    for (let tx = -halfSpan; tx <= halfSpan; tx += 4.5) {
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 3.0), tieMat);
      tie.position.set(tx, trackY, trackZ);
      this.content.add(tie);
    }

    // Train locomotive + 3 coaches
    const trainGroup = new THREE.Group();
    const cars: THREE.Object3D[] = [];
    const locoMat = new THREE.MeshStandardMaterial({ color: '#1d4e89', roughness: 0.38, metalness: 0.45 });
    const coachMat = new THREE.MeshStandardMaterial({ color: '#e6e8ec', roughness: 0.42, metalness: 0.2 });
    const winMat = new THREE.MeshStandardMaterial({ color: '#ffe5a8', emissive: '#ffcf70', emissiveIntensity: 0.55 });
    this.lampBulbs.push(winMat);

    for (let i = 0; i < 4; i++) {
      const car = new THREE.Mesh(
        new THREE.BoxGeometry(10.5, 3.2, 2.75),
        i === 0 ? locoMat : coachMat,
      );
      car.position.set(-i * 11.4, trackY + 1.85, trackZ);
      car.castShadow = shadow;
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(10.55, 0.42, 2.8),
        new THREE.MeshStandardMaterial({ color: '#d9534f', roughness: 0.4 }),
      );
      stripe.position.y = -0.35;
      car.add(stripe);
      const win = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.85, 2.82), winMat);
      win.position.y = 0.45;
      car.add(win);
      trainGroup.add(car);
      cars.push(car);
    }

    this.content.add(trainGroup);
    this.train = {
      group: trainGroup,
      cars,
      posX: -50,
      trackZ,
      trackY,
      halfSpan,
      speed: 19,
      dir: 1,
    };
  }

  private spawnNpcs(world: EarthWorld, roadX: number, zStart: number, zEnd: number, count: number): void {
    const shirtColors = ['#e76f51', '#2a9d8f', '#457b9d', '#f4a261', '#e63946', '#6d597a', '#f2e8cf'];
    const skinColors = ['#e0b695', '#c89268', '#a06a44', '#f0cfb2'];
    const pantMat = new THREE.MeshStandardMaterial({ color: '#2b3440', roughness: 0.88 });
    const headGeo = new THREE.SphereGeometry(0.2, 8, 8);
    const torsoGeo = new THREE.BoxGeometry(0.46, 0.62, 0.26);
    const limbGeo = new THREE.BoxGeometry(0.14, 0.56, 0.14);

    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const laneX = roadX + side * (world.region.hasCity ? 8.2 : 3.2);
      const z = zStart + 8 + (Math.random() * Math.max(18, zEnd - zStart - 16));
      const y = world.groundHeightAt(laneX, z);
      if (y < world.waterLevelAt(laneX, z) + 0.3) continue;

      const g = new THREE.Group();
      const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColors[i % shirtColors.length], roughness: 0.8 });
      const skinMat = new THREE.MeshStandardMaterial({ color: skinColors[i % skinColors.length], roughness: 0.75 });

      const torso = new THREE.Mesh(torsoGeo, shirtMat);
      torso.position.y = 1.04;
      g.add(torso);
      const head = new THREE.Mesh(headGeo, skinMat);
      head.position.y = 1.56;
      g.add(head);

      const leftLeg = new THREE.Mesh(limbGeo, pantMat);
      leftLeg.position.set(-0.12, 0.48, 0);
      const rightLeg = new THREE.Mesh(limbGeo, pantMat);
      rightLeg.position.set(0.12, 0.48, 0);
      const leftArm = new THREE.Mesh(limbGeo, shirtMat);
      leftArm.position.set(-0.32, 1.0, 0);
      const rightArm = new THREE.Mesh(limbGeo, shirtMat);
      rightArm.position.set(0.32, 1.0, 0);
      g.add(leftLeg, rightLeg, leftArm, rightArm);

      g.position.set(laneX, y, z);
      this.content.add(g);
      this.npcs.push({
        group: g,
        leftLeg,
        rightLeg,
        leftArm,
        rightArm,
        x: laneX,
        z,
        minZ: zStart + 6,
        maxZ: zEnd - 6,
        dir: i % 3 === 0 ? -1 : 1,
        speed: 1.45 + Math.random() * 1.15,
        phase: Math.random() * Math.PI * 2,
        laneX,
        axis: 'z',
        baseCoord: z,
      });
    }
  }

  public getVehicle(id: string): VehicleEntity | undefined {
    return this.vehicles.find((v) => v.id === id);
  }

  public findNearestInteractable(px: number, _py: number, pz: number): NearbyPrompt | null {
    let best: NearbyPrompt | null = null;
    let bestD = Infinity;

    for (const v of this.vehicles) {
      const threshold = v.kind === 'ship' ? 14 : v.kind === 'bus' ? 7.2 : v.kind === 'boat' ? 7.6 : 5.2;
      const d = Math.hypot(px - v.x, pz - v.z);
      if (d < threshold && d < bestD) {
        bestD = d;
        best = { id: v.id, kind: v.kind as InteractableKind, label: v.label };
      }
    }

    for (const p of this.places) {
      const d = Math.hypot(px - p.x, pz - p.z);
      if (d < p.radius && d < bestD) {
        bestD = d;
        best = { id: p.id, kind: p.kind, label: p.label };
      }
    }

    return best;
  }

  public updateVehicle(
    id: string,
    dt: number,
    throttle: number,
    steer: number,
    world: EarthWorld,
  ): VehicleEntity | null {
    const v = this.getVehicle(id);
    if (!v) return null;

    const targetSpeed = throttle * v.maxSpeed;
    v.speed = THREE.MathUtils.damp(v.speed, targetSpeed, throttle !== 0 ? 2.6 : 3.2, dt);

    const turnFactor = Math.min(1, Math.abs(v.speed) / 4.2 + 0.25);
    const reverseSign = v.speed >= -0.2 ? 1 : -1;
    v.yaw -= steer * v.turnRate * turnFactor * reverseSign * dt;

    const nx = v.x + Math.sin(v.yaw) * v.speed * dt;
    const nz = v.z + Math.cos(v.yaw) * v.speed * dt;
    const nextGround = world.groundHeightAt(nx, nz);
    const waterH = world.waterLevelAt(nx, nz);

    if (v.waterborne) {
      if (nextGround < waterH - 0.55) {
        v.x = nx;
        v.z = nz;
      } else {
        v.speed *= -0.25;
      }
      v.y = waterH + Math.sin(performance.now() * 0.002 + v.x * 0.2) * 0.14;
    } else {
      if (nextGround >= waterH - 0.15) {
        v.x = nx;
        v.z = nz;
        v.y = nextGround;
      } else {
        v.speed *= -0.35;
      }
    }

    v.group.position.set(v.x, v.y, v.z);
    v.group.rotation.y = v.yaw;

    // Spin wheels realistically
    for (const w of v.wheels) {
      w.rotation.x += v.speed * dt * 1.4;
    }
    return v;
  }

  public update(
    dt: number,
    time: number,
    world: EarthWorld,
    playerX: number,
    playerZ: number,
    dayLightFactor: number,
  ): void {
    // Lamp & window glow intensifies at dusk/night
    const glow = THREE.MathUtils.lerp(1.4, 0.18, dayLightFactor);
    for (const mat of this.lampBulbs) {
      mat.emissiveIntensity = glow;
    }

    // Gentle bobbing for parked boats & ship
    for (const v of this.vehicles) {
      if (v.waterborne) {
        v.group.position.y = world.waterLevelAt(v.x, v.z) + Math.sin(time * 1.6 + v.x * 0.25) * 0.16;
        v.group.rotation.z = Math.sin(time * 1.1 + v.z * 0.15) * 0.025;
      }
    }

    // Animated express train
    if (this.train) {
      const tr = this.train;
      tr.posX += tr.speed * tr.dir * dt;
      if (tr.posX > tr.halfSpan) tr.posX = -tr.halfSpan;
      tr.cars.forEach((car, i) => {
        car.position.x = tr.posX - i * 11.4;
      });
    }

    // Articulated walking NPCs
    for (const npc of this.npcs) {
      const dPlayer = Math.hypot(playerX - npc.x, playerZ - npc.z);
      if (dPlayer < 3.4) {
        npc.group.rotation.y = Math.atan2(playerX - npc.x, playerZ - npc.z);
        npc.leftLeg.rotation.x = 0;
        npc.rightLeg.rotation.x = 0;
        npc.leftArm.rotation.x = 0;
        npc.rightArm.rotation.x = 0;
        continue;
      }
      npc.z += npc.dir * npc.speed * dt;
      if (npc.z > npc.maxZ) npc.dir = -1;
      if (npc.z < npc.minZ) npc.dir = 1;
      const ny = world.groundHeightAt(npc.x, npc.z);
      npc.group.position.set(npc.x, ny, npc.z);
      npc.group.rotation.y = npc.dir > 0 ? 0 : Math.PI;
      npc.phase += dt * npc.speed * 4.5;
      const swing = Math.sin(npc.phase) * 0.55;
      npc.leftLeg.rotation.x = swing;
      npc.rightLeg.rotation.x = -swing;
      npc.leftArm.rotation.x = -swing * 0.7;
      npc.rightArm.rotation.x = swing * 0.7;
    }
  }

  private clearContent(): void {
    while (this.content.children.length > 0) {
      const ch = this.content.children[0];
      this.content.remove(ch);
      ch.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const m = obj.material;
          if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
          else m.dispose();
        }
      });
    }
    this.ownedTextures.forEach((t) => t.dispose());
    this.ownedTextures = [];
    this.vehicles = [];
    this.places = [];
    this.npcs = [];
    this.lampBulbs = [];
    this.train = null;
  }

  public dispose(): void {
    this.clearContent();
  }
}
