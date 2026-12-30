import * as THREE from 'three';
import { mulberry32 } from './noise';
import type { ProceduralTextureSet } from './textures';
import type { EngineStats, WorldSettings } from './types';
import type { EarthWorld } from './world';

export const CHUNK_SIZE = 72; // world meters per partitioned chunk cell

const _vec3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _frustum = new THREE.Frustum();
const _projScreen = new THREE.Matrix4();
const _testSphere = new THREE.Sphere();

interface TerrainChunk {
  key: string;
  cx: number;
  cz: number;
  worldX: number;
  worldZ: number;
  group: THREE.Group;
  terrainLOD: THREE.LOD;
  terrainMeshes: THREE.Mesh[];
  propsHigh: THREE.Group;
  propsLow: THREE.Group;
  grassMesh: THREE.InstancedMesh | null;
  bounds: THREE.Box3;
  sphere: THREE.Sphere;
  peakY: number;
  fade: number; // 0..1 smooth anti-pop-in dissolve fade
  currentLod: 0 | 1 | 2;
}

/**
 * World Partitioning + Level Streaming + Multi-LOD + Frustum/Occlusion/Backface Culling Manager.
 * Dynamically loads/unloads 72m×72m chunk cells around the player within a per-frame budget.
 */
export class ChunkManager {
  public readonly root = new THREE.Group();
  private chunks = new Map<string, TerrainChunk>();
  private loadQueue: Array<{ cx: number; cz: number; distSq: number }> = [];
  private queuedKeys = new Set<string>();
  private textures: ProceduralTextureSet;
  private isSoftwareGl: boolean;

  private terrainMat: THREE.MeshStandardMaterial;
  private trunkMat: THREE.MeshStandardMaterial;
  private foliageMat: THREE.MeshStandardMaterial;
  private rockMat: THREE.MeshStandardMaterial;
  private grassMat: THREE.MeshStandardMaterial;

  // Shared unit geometries (reused across every chunk to avoid GC/VRAM bloat)
  private geoTrunk: THREE.BufferGeometry;
  private geoCrown0: THREE.BufferGeometry;
  private geoCrown1: THREE.BufferGeometry;
  private geoCrown2: THREE.BufferGeometry;
  private geoCrownLow: THREE.BufferGeometry;
  private geoRockHigh: THREE.BufferGeometry;
  private geoRockLow: THREE.BufferGeometry;
  private geoGrassBlade: THREE.BufferGeometry;

  private activeRegionId = '';
  public readonly stats: EngineStats = {
    loadedChunks: 0,
    visibleChunks: 0,
    frustumCulled: 0,
    occlusionCulled: 0,
    lodHigh: 0,
    lodMid: 0,
    lodLow: 0,
    queuedChunks: 0,
  };

  constructor(textures: ProceduralTextureSet, isSoftwareGl: boolean) {
    this.root.name = 'world-partition-root';
    this.textures = textures;
    this.isSoftwareGl = isSoftwareGl;

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: textures.terrainDetailAlbedo,
      normalMap: textures.terrainNormal,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: textures.terrainRoughness,
      roughness: 0.88,
      metalness: 0.05,
      side: THREE.FrontSide,
    });

    this.trunkMat = new THREE.MeshStandardMaterial({
      color: '#5f4936',
      map: textures.barkAlbedo,
      normalMap: textures.barkNormal,
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.FrontSide,
    });

    this.foliageMat = new THREE.MeshStandardMaterial({
      color: '#2e5833',
      roughness: 0.82,
      metalness: 0.0,
      side: THREE.FrontSide,
    });

    this.rockMat = new THREE.MeshStandardMaterial({
      color: '#4e555c',
      normalMap: textures.terrainNormal,
      roughness: 0.74,
      metalness: 0.07,
      side: THREE.FrontSide,
    });

    // Wind-animated wild grass tuft material (backface off for double-sided blades)
    this.grassMat = new THREE.MeshStandardMaterial({
      color: '#5d8a3f',
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    // Shared geometries
    this.geoTrunk = new THREE.CylinderGeometry(0.22, 0.42, 4.8, 7);
    this.geoTrunk.translate(0, 2.4, 0);

    this.geoCrown0 = new THREE.ConeGeometry(2.85, 4.5, 8);
    this.geoCrown0.translate(0, 4.2, 0);
    this.geoCrown1 = new THREE.ConeGeometry(2.2, 4.1, 8);
    this.geoCrown1.translate(0, 6.55, 0);
    this.geoCrown2 = new THREE.ConeGeometry(1.5, 3.6, 7);
    this.geoCrown2.translate(0, 8.75, 0);

    // Simplified low-LOD canopy cone for distant chunks
    this.geoCrownLow = new THREE.ConeGeometry(2.7, 7.6, 5);
    this.geoCrownLow.translate(0, 6.2, 0);

    this.geoRockHigh = new THREE.DodecahedronGeometry(1.4, 1);
    this.geoRockLow = new THREE.DodecahedronGeometry(1.4, 0);

    // Crossed blade tuft geometry for lush ground cover
    this.geoGrassBlade = new THREE.ConeGeometry(0.22, 0.92, 4);
    this.geoGrassBlade.translate(0, 0.46, 0);
  }

  public setBackfaceCulling(enabled: boolean): void {
    const side = enabled ? THREE.FrontSide : THREE.DoubleSide;
    if (this.terrainMat.side !== side) {
      this.terrainMat.side = side;
      this.terrainMat.needsUpdate = true;
    }
    if (this.trunkMat.side !== side) {
      this.trunkMat.side = side;
      this.trunkMat.needsUpdate = true;
    }
    if (this.foliageMat.side !== side) {
      this.foliageMat.side = side;
      this.foliageMat.needsUpdate = true;
    }
    if (this.rockMat.side !== side) {
      this.rockMat.side = side;
      this.rockMat.needsUpdate = true;
    }
  }

  public syncRegion(world: EarthWorld): void {
    // Unload all existing chunks when switching Earth region
    this.clearAllChunks();
    this.activeRegionId = world.region.id;

    const r = world.region;
    this.rockMat.color.set(r.rockColor);
    this.grassMat.color.set(r.grassColor).offsetHSL(0.02, 0.08, 0.08);
    this.trunkMat.color.set(r.treeType === 'bamboo' ? '#5e7e3c' : '#5f4936');
    this.foliageMat.color.set(
      r.treeType === 'bamboo'
        ? '#4b863e'
        : r.treeType === 'palm'
          ? '#3e7a34'
          : r.id === 'patagonia'
            ? '#314f38'
            : '#2c5631',
    );

    // Pre-build immediate 3x3 hero chunks synchronously so spawn frame is crisp & complete!
    const sp = world.spawnPosition();
    const scx = Math.round(sp.x / CHUNK_SIZE);
    const scz = Math.round(sp.z / CHUNK_SIZE);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        this.buildChunk(scx + dx, scz + dz, world, true);
      }
    }
  }

  public clearAllChunks(): void {
    this.chunks.forEach((c) => this.disposeChunk(c));
    this.chunks.clear();
    this.loadQueue = [];
    this.queuedKeys.clear();
  }

  private chunkKey(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  private buildTerrainGeo(
    worldX: number,
    worldZ: number,
    segs: number,
    world: EarthWorld,
  ): { geo: THREE.BufferGeometry; minY: number; maxY: number } {
    const geo = new THREE.PlaneGeometry(CHUNK_SIZE + 0.35, CHUNK_SIZE + 0.35, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    const r = world.region;
    const grassCol = new THREE.Color(r.grassColor);
    const lushCol = grassCol.clone().offsetHSL(0.03, 0.09, 0.08);
    const rockCol = new THREE.Color(r.rockColor);
    const strataCol = rockCol.clone().multiplyScalar(0.72);
    const sandCol = new THREE.Color(r.sandColor);
    const wetSand = sandCol.clone().multiplyScalar(0.56);
    const snowCol = new THREE.Color(r.snowColor);
    const tmp = new THREE.Color();

    let minY = Infinity;
    let maxY = -Infinity;

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + worldX;
      const wz = pos.getZ(i) + worldZ;
      const wy = world.groundHeightAt(wx, wz);
      pos.setY(i, wy);
      if (wy < minY) minY = wy;
      if (wy > maxY) maxY = wy;
    }

    geo.computeVertexNormals();
    const norm = geo.attributes.normal as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + worldX;
      const wy = pos.getY(i);
      const wz = pos.getZ(i) + worldZ;
      const ny = norm.getY(i);
      const slope = 1 - Math.max(0, ny);

      if (r.id === 'sahara') {
        tmp.copy(sandCol);
        const oasisMask = Math.exp(-((wx - 10) ** 2 + (wz - 12) ** 2) / (38 * 38));
        if (wy < r.waterLevel + 1.8) tmp.lerp(grassCol, oasisMask * 0.78);
        else tmp.lerp(rockCol, Math.max(0, (slope - 0.14) * 2.2));
      } else {
        // Rich meadow patch variation
        const meadowNoise = Math.sin(wx * 0.075 + wz * 0.05) * 0.5 + 0.5;
        tmp.copy(grassCol).lerp(lushCol, meadowNoise * 0.65);

        // Wet darkened shoreline / riverbed
        const shoreBlend = 1 - THREE.MathUtils.smoothstep(wy, r.waterLevel - 1.5, r.waterLevel + 2.4);
        tmp.lerp(wy < r.waterLevel + 0.55 ? wetSand : sandCol, shoreBlend * 0.88);

        // Rock strata banding on cliff faces
        const strata = Math.sin(wy * 0.9 + Math.sin(wx * 0.09) * 1.4) * 0.5 + 0.5;
        const cliffCol = tmp.clone().copy(rockCol).lerp(strataCol, strata * 0.45);
        const rockBlend = THREE.MathUtils.smoothstep(slope, 0.13, 0.32);
        tmp.lerp(cliffCol, rockBlend);

        // Alpine snowline with soft slope falloff
        const snowBlend =
          THREE.MathUtils.smoothstep(wy, r.snowLine - 6, r.snowLine + 9) *
          (1 - THREE.MathUtils.smoothstep(slope, 0.32, 0.58));
        tmp.lerp(snowCol, snowBlend);
      }

      // Subtle crevice ambient occlusion based on elevation slope transitions
      const ao = 0.88 + Math.min(0.14, ny * 0.16);
      colors[i * 3] = tmp.r * ao;
      colors[i * 3 + 1] = tmp.g * ao;
      colors[i * 3 + 2] = tmp.b * ao;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return { geo, minY, maxY };
  }

  private buildChunk(
    cx: number,
    cz: number,
    world: EarthWorld,
    instant = false,
  ): TerrainChunk {
    const key = this.chunkKey(cx, cz);
    const existing = this.chunks.get(key);
    if (existing) return existing;

    const worldX = cx * CHUNK_SIZE;
    const worldZ = cz * CHUNK_SIZE;
    const group = new THREE.Group();
    group.position.set(worldX, 0, worldZ);

    // Real THREE.LOD multi-resolution terrain (High / Mid / Low)
    const segHigh = this.isSoftwareGl ? 24 : 38;
    const segMid = this.isSoftwareGl ? 14 : 20;
    const segLow = 8;

    const hData = this.buildTerrainGeo(worldX, worldZ, segHigh, world);
    const mData = this.buildTerrainGeo(worldX, worldZ, segMid, world);
    const lData = this.buildTerrainGeo(worldX, worldZ, segLow, world);

    const meshH = new THREE.Mesh(hData.geo, this.terrainMat);
    const meshM = new THREE.Mesh(mData.geo, this.terrainMat);
    const meshL = new THREE.Mesh(lData.geo, this.terrainMat);
    [meshH, meshM, meshL].forEach((m) => {
      m.receiveShadow = true;
      m.castShadow = false;
    });

    const terrainLOD = new THREE.LOD();
    terrainLOD.addLevel(meshH, 0);
    terrainLOD.addLevel(meshM, 95);
    terrainLOD.addLevel(meshL, 185);
    group.add(terrainLOD);

    // Chunk-local instanced flora, rocks & swaying meadow grass tufts
    const propsHigh = new THREE.Group();
    const propsLow = new THREE.Group();
    group.add(propsHigh, propsLow);

    const r = world.region;
    const rng = mulberry32((cx * 73856093) ^ (cz * 19349663) ^ (r.seed * 83492791));

    const maxTrees = Math.round(6 + r.treeDensity * 18);
    const treeData: { lx: number; ly: number; lz: number; s: number; rot: number; tint: number }[] = [];
    for (let i = 0; i < maxTrees * 2 && treeData.length < maxTrees; i++) {
      const lx = (rng() - 0.5) * CHUNK_SIZE;
      const lz = (rng() - 0.5) * CHUNK_SIZE;
      const wx = worldX + lx;
      const wz = worldZ + lz;
      const wy = world.groundHeightAt(wx, wz);
      const wl = world.waterLevelAt(wx, wz);
      if (wy < wl + 1.05 || wy > r.snowLine - 4) continue;
      if (world.slopeAt(wx, wz) > 0.34) continue;
      if (r.hasWaterfall && Math.abs(wx) < 16 && wz > -68 && wz < 18) continue;
      if (Math.hypot(wx - 16, wz - 8) < 6.5) continue;
      if (r.id === 'sahara' && Math.hypot(wx - 10, wz - 12) > 52) continue;
      treeData.push({
        lx,
        ly: wy - 0.2,
        lz,
        s: 0.78 + rng() * 0.65,
        rot: rng() * Math.PI * 2,
        tint: (rng() - 0.5) * 0.14,
      });
    }

    if (treeData.length > 0) {
      const tMeshH = new THREE.InstancedMesh(this.geoTrunk, this.trunkMat, treeData.length);
      const c0 = new THREE.InstancedMesh(this.geoCrown0, this.foliageMat, treeData.length);
      const c1 = new THREE.InstancedMesh(this.geoCrown1, this.foliageMat, treeData.length);
      const c2 = new THREE.InstancedMesh(this.geoCrown2, this.foliageMat, treeData.length);
      const cLow = new THREE.InstancedMesh(this.geoCrownLow, this.foliageMat, treeData.length);

      tMeshH.castShadow = !this.isSoftwareGl;
      c0.castShadow = !this.isSoftwareGl;
      c1.castShadow = !this.isSoftwareGl;
      c2.castShadow = !this.isSoftwareGl;
      tMeshH.receiveShadow = true;
      c0.receiveShadow = true;

      treeData.forEach((td, i) => {
        _euler.set(0, td.rot, 0);
        _quat.setFromEuler(_euler);
        _scale.set(td.s, td.s * (0.9 + (td.tint + 0.07)), td.s);
        _vec3.set(td.lx, td.ly, td.lz);
        _mat4.compose(_vec3, _quat, _scale);
        tMeshH.setMatrixAt(i, _mat4);
        c0.setMatrixAt(i, _mat4);
        c1.setMatrixAt(i, _mat4);
        c2.setMatrixAt(i, _mat4);
        cLow.setMatrixAt(i, _mat4);

        _color.set(this.foliageMat.color).offsetHSL(td.tint * 0.25, 0, td.tint);
        c0.setColorAt(i, _color);
        c1.setColorAt(i, _color);
        c2.setColorAt(i, _color);
        cLow.setColorAt(i, _color);
      });

      [tMeshH, c0, c1, c2, cLow].forEach((m) => {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        m.computeBoundingSphere();
      });
      propsHigh.add(tMeshH, c0, c1, c2);
      propsLow.add(cLow);
    }

    // Scattered rocks/boulders with high/low LOD
    const rockCount = 9;
    const rockData: { lx: number; ly: number; lz: number; sx: number; sy: number; sz: number; rot: number; tint: number }[] = [];
    for (let i = 0; i < rockCount * 2 && rockData.length < rockCount; i++) {
      const lx = (rng() - 0.5) * CHUNK_SIZE;
      const lz = (rng() - 0.5) * CHUNK_SIZE;
      const wx = worldX + lx;
      const wz = worldZ + lz;
      const wy = world.groundHeightAt(wx, wz);
      if (wy < r.waterLevel - 0.6) continue;
      if (Math.hypot(wx - 16, wz - 8) < 5.5) continue;
      rockData.push({
        lx,
        ly: wy + 0.15,
        lz,
        sx: 0.65 + rng() * 1.65,
        sy: 0.45 + rng() * 1.15,
        sz: 0.65 + rng() * 1.65,
        rot: rng() * Math.PI * 2,
        tint: (rng() - 0.5) * 0.16,
      });
    }
    if (rockData.length > 0) {
      const rH = new THREE.InstancedMesh(this.geoRockHigh, this.rockMat, rockData.length);
      const rL = new THREE.InstancedMesh(this.geoRockLow, this.rockMat, rockData.length);
      rH.castShadow = !this.isSoftwareGl;
      rH.receiveShadow = true;
      rockData.forEach((rd, i) => {
        _euler.set(rd.tint, rd.rot, rd.tint * 0.6);
        _quat.setFromEuler(_euler);
        _scale.set(rd.sx, rd.sy, rd.sz);
        _vec3.set(rd.lx, rd.ly, rd.lz);
        _mat4.compose(_vec3, _quat, _scale);
        rH.setMatrixAt(i, _mat4);
        rL.setMatrixAt(i, _mat4);
        _color.set(r.rockColor).offsetHSL(0, 0, rd.tint);
        rH.setColorAt(i, _color);
        rL.setColorAt(i, _color);
      });
      [rH, rL].forEach((m) => {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        m.computeBoundingSphere();
      });
      propsHigh.add(rH);
      propsLow.add(rL);
    }

    // Lush wild grass tufts on near meadow chunks (enhanced visual fidelity!)
    let grassMesh: THREE.InstancedMesh | null = null;
    if (r.id !== 'sahara') {
      const grassTarget = this.isSoftwareGl ? 36 : 92;
      const grassPos: { lx: number; ly: number; lz: number; s: number; rot: number; tint: number }[] = [];
      for (let i = 0; i < grassTarget * 2 && grassPos.length < grassTarget; i++) {
        const lx = (rng() - 0.5) * CHUNK_SIZE;
        const lz = (rng() - 0.5) * CHUNK_SIZE;
        const wx = worldX + lx;
        const wz = worldZ + lz;
        const wy = world.groundHeightAt(wx, wz);
        if (wy < r.waterLevel + 0.65 || wy > r.snowLine - 4) continue;
        if (world.slopeAt(wx, wz) > 0.28) continue;
        grassPos.push({
          lx,
          ly: wy - 0.05,
          lz,
          s: 0.6 + rng() * 0.9,
          rot: rng() * Math.PI * 2,
          tint: (rng() - 0.5) * 0.16,
        });
      }
      if (grassPos.length > 0) {
        grassMesh = new THREE.InstancedMesh(this.geoGrassBlade, this.grassMat, grassPos.length);
        grassPos.forEach((gp, i) => {
          _euler.set((rng() - 0.5) * 0.18, gp.rot, (rng() - 0.5) * 0.18);
          _quat.setFromEuler(_euler);
          _scale.set(gp.s, gp.s * 1.1, gp.s);
          _vec3.set(gp.lx, gp.ly, gp.lz);
          _mat4.compose(_vec3, _quat, _scale);
          grassMesh!.setMatrixAt(i, _mat4);
          _color.set(r.grassColor).offsetHSL(0.03 + gp.tint * 0.1, 0.1, 0.08 + gp.tint);
          grassMesh!.setColorAt(i, _color);
        });
        grassMesh.instanceMatrix.needsUpdate = true;
        if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
        grassMesh.computeBoundingSphere();
        propsHigh.add(grassMesh);
      }
    }

    const half = CHUNK_SIZE * 0.5;
    const bounds = new THREE.Box3(
      new THREE.Vector3(worldX - half, hData.minY - 2, worldZ - half),
      new THREE.Vector3(worldX + half, Math.max(hData.maxY + 12, r.waterLevel + 6), worldZ + half),
    );
    const sphere = new THREE.Sphere();
    bounds.getBoundingSphere(sphere);

    const chunk: TerrainChunk = {
      key,
      cx,
      cz,
      worldX,
      worldZ,
      group,
      terrainLOD,
      terrainMeshes: [meshH, meshM, meshL],
      propsHigh,
      propsLow,
      grassMesh,
      bounds,
      sphere,
      peakY: hData.maxY,
      fade: instant ? 1 : 0.01,
      currentLod: 0,
    };

    // Anti-pop-in smooth vertical settle scale on newly streamed chunks
    if (!instant) {
      group.position.y = -3.2;
    }

    this.root.add(group);
    this.chunks.set(key, chunk);
    return chunk;
  }

  private disposeChunk(chunk: TerrainChunk): void {
    this.root.remove(chunk.group);
    chunk.terrainMeshes.forEach((m) => m.geometry.dispose());
    chunk.propsHigh.children.forEach((ch) => {
      if (ch instanceof THREE.InstancedMesh) {
        ch.dispose();
      }
    });
    chunk.propsLow.children.forEach((ch) => {
      if (ch instanceof THREE.InstancedMesh) {
        ch.dispose();
      }
    });
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    camera: THREE.PerspectiveCamera,
    world: EarthWorld,
    settings: WorldSettings,
  ): void {
    if (this.activeRegionId !== world.region.id) {
      this.syncRegion(world);
    }

    this.setBackfaceCulling(settings.backfaceCulling);

    const drawDist = settings.drawDistance;
    const chunkRadius = Math.max(2, Math.ceil(drawDist / CHUNK_SIZE));
    const playerCx = Math.round(playerX / CHUNK_SIZE);
    const playerCz = Math.round(playerZ / CHUNK_SIZE);

    // 1. World Partitioning: queue nearby chunks & unload far chunks
    if (settings.worldStreaming) {
      for (let dz = -chunkRadius; dz <= chunkRadius; dz++) {
        for (let dx = -chunkRadius; dx <= chunkRadius; dx++) {
          const cx = playerCx + dx;
          const cz = playerCz + dz;
          const distM = Math.hypot(dx * CHUNK_SIZE, dz * CHUNK_SIZE);
          if (distM > drawDist + CHUNK_SIZE * 0.65) continue;
          const key = this.chunkKey(cx, cz);
          if (!this.chunks.has(key) && !this.queuedKeys.has(key)) {
            this.loadQueue.push({ cx, cz, distSq: dx * dx + dz * dz });
            this.queuedKeys.add(key);
          }
        }
      }

      // Unload & dispose chunks beyond draw distance (+ margin for hysteresis)
      const unloadDist = drawDist + CHUNK_SIZE * 1.45;
      for (const [key, chunk] of this.chunks.entries()) {
        const d = Math.hypot(chunk.worldX - playerX, chunk.worldZ - playerZ);
        if (d > unloadDist) {
          this.disposeChunk(chunk);
          this.chunks.delete(key);
        }
      }

      // Process streaming queue closest-first (budget: 1 chunk per frame to prevent hitches)
      if (this.loadQueue.length > 0) {
        this.loadQueue.sort((a, b) => a.distSq - b.distSq);
        const budget = this.isSoftwareGl ? 1 : 2;
        for (let b = 0; b < budget && this.loadQueue.length > 0; b++) {
          const item = this.loadQueue.shift()!;
          const key = this.chunkKey(item.cx, item.cz);
          this.queuedKeys.delete(key);
          const distM = Math.hypot(
            (item.cx - playerCx) * CHUNK_SIZE,
            (item.cz - playerCz) * CHUNK_SIZE,
          );
          if (distM <= drawDist + CHUNK_SIZE) {
            this.buildChunk(item.cx, item.cz, world, false);
          }
        }
      }
    }

    // 2. Prepare Frustum Culling projection matrix
    camera.updateMatrixWorld();
    _projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreen);

    const camPos = camera.position;
    let visible = 0;
    let frustumCulled = 0;
    let occlusionCulled = 0;
    let lodHigh = 0;
    let lodMid = 0;
    let lodLow = 0;

    // 3. Per-chunk anti-pop-in fade, LOD selection, Frustum Culling & Terrain Occlusion Culling
    for (const chunk of this.chunks.values()) {
      // Smooth anti-pop-in arrival settle (eliminates jarring sudden pops!)
      if (chunk.fade < 1) {
        chunk.fade = Math.min(1, chunk.fade + dt * 2.4);
        const ease = 1 - Math.pow(1 - chunk.fade, 3);
        chunk.group.position.y = -3.2 * (1 - ease);
      }

      const dist = Math.hypot(chunk.worldX - camPos.x, chunk.worldZ - camPos.z);

      // Draw distance check
      if (dist > drawDist + CHUNK_SIZE * 0.72) {
        chunk.group.visible = false;
        continue;
      }

      // Frustum Culling
      if (settings.frustumCulling) {
        _testSphere.copy(chunk.sphere);
        if (!_frustum.intersectsSphere(_testSphere)) {
          chunk.group.visible = false;
          frustumCulled++;
          continue;
        }
      }

      // Terrain-Ridge Occlusion Culling (skip distant low chunks hidden behind tall foreground ridges)
      if (settings.occlusionCulling && dist > CHUNK_SIZE * 1.8) {
        const midX = (camPos.x + chunk.worldX) * 0.5;
        const midZ = (camPos.z + chunk.worldZ) * 0.5;
        const ridgeY = world.groundHeightAt(midX, midZ);
        const rayPeakY = Math.max(camPos.y, chunk.peakY + 10);
        const interpRayY = (camPos.y + chunk.peakY + 12) * 0.5;
        if (ridgeY > interpRayY + 14 && ridgeY > rayPeakY - 4) {
          chunk.group.visible = false;
          occlusionCulled++;
          continue;
        }
      }

      chunk.group.visible = true;
      visible++;

      // LOD Level Selection (Terrain + Flora detail tier)
      let lodLevel: 0 | 1 | 2 = 0;
      if (settings.lodEnabled) {
        if (dist < 105) lodLevel = 0;
        else if (dist < 195) lodLevel = 1;
        else lodLevel = 2;
      }
      chunk.currentLod = lodLevel;

      if (lodLevel === 0) {
        lodHigh++;
        chunk.propsHigh.visible = true;
        chunk.propsLow.visible = false;
        if (chunk.grassMesh) chunk.grassMesh.visible = true;
      } else if (lodLevel === 1) {
        lodMid++;
        chunk.propsHigh.visible = false;
        chunk.propsLow.visible = true;
      } else {
        lodLow++;
        chunk.propsHigh.visible = false;
        chunk.propsLow.visible = false;
      }

      // Force matching terrain mesh level when LOD toggled off
      if (!settings.lodEnabled) {
        chunk.terrainMeshes[0].visible = true;
        chunk.terrainMeshes[1].visible = false;
        chunk.terrainMeshes[2].visible = false;
      } else {
        chunk.terrainLOD.update(camera);
      }
    }

    this.stats.loadedChunks = this.chunks.size;
    this.stats.visibleChunks = visible;
    this.stats.frustumCulled = frustumCulled;
    this.stats.occlusionCulled = occlusionCulled;
    this.stats.lodHigh = lodHigh;
    this.stats.lodMid = lodMid;
    this.stats.lodLow = lodLow;
    this.stats.queuedChunks = this.loadQueue.length;
  }

  public dispose(): void {
    this.clearAllChunks();
    this.geoTrunk.dispose();
    this.geoCrown0.dispose();
    this.geoCrown1.dispose();
    this.geoCrown2.dispose();
    this.geoCrownLow.dispose();
    this.geoRockHigh.dispose();
    this.geoRockLow.dispose();
    this.geoGrassBlade.dispose();
    this.terrainMat.dispose();
    this.trunkMat.dispose();
    this.foliageMat.dispose();
    this.rockMat.dispose();
    this.grassMat.dispose();
  }
}
