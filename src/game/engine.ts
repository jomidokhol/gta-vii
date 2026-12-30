import * as THREE from 'three';
import { AtmosphereSystem } from './atmosphere';
import { SoundscapeEngine } from './audio';
import { ExplorerCharacter } from './character';
import { ChunkManager } from './chunkManager';
import { CivilizationSystem } from './civilization';
import { CinematicPostFX } from './postprocessing';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import type {
  ActiveWeather,
  GamePhase,
  HudSnapshot,
  NearbyPrompt,
  PlayerMotionState,
  RegionBiomeProfile,
  VehicleKind,
  WorldSettings,
} from './types';
import { WaterSystem } from './water';
import { WildlifeSystem } from './wildlife';
import { EarthWorld, LANDMARK_REGIONS } from './world';

const _vec3 = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class TerraEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private world: EarthWorld;
  private atmosphere: AtmosphereSystem;
  private water: WaterSystem;
  private character: ExplorerCharacter;
  private wildlife: WildlifeSystem;
  private postFX: CinematicPostFX;
  private audio: SoundscapeEngine;
  private isSoftwareGl: boolean;

  // World Partitioning & Level Streaming ChunkManager
  private chunkManager: ChunkManager;
  private civilization: CivilizationSystem;

  // Loop & lifecycle
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private elapsed = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private hudTimer = 0;

  // Game state
  private phase: GamePhase = 'title';
  private settings: WorldSettings = {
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
    showMobileControls: false,
  };
  private activeWeather: ActiveWeather = LANDMARK_REGIONS[0].defaultWeather;
  private autoWeatherTimer = 28;
  private landmarksVisited = new Set<string>([LANDMARK_REGIONS[0].id]);
  private activeVehicleId: string | null = null;
  private activeVehicleKind: VehicleKind | null = null;
  private nearbyPrompt: NearbyPrompt | null = null;
  private coins = 120;

  // Physics state
  private playerX = 16;
  private playerY = 4;
  private playerZ = 8;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private playerYaw = Math.PI;
  private grounded = true;
  private inWater = false;
  private gliding = false;
  private stamina = 100;
  private coyoteTimer = 0;
  private jumpBuffer = 0;
  private distanceMeters = 0;
  private stepTimer = 0;
  private bankAngle = 0;
  private motionState: PlayerMotionState = 'idle';

  // Camera state
  private camYaw = Math.PI * 0.92;
  private camPitch = 0.24;
  private camDist = 9.5;
  private camPos = new THREE.Vector3(24, 9, 18);
  private camLook = new THREE.Vector3(0, 8, -40);
  private screenShake = 0;

  // Wind physics
  private windX = 2.6;
  private windZ = 1.2;
  private windSpeed = 2.9;

  // Input (desktop + multi-touch mobile joystick + isolated camera-look pointerId)
  private keys = new Set<string>();
  private dragging = false;
  private lookPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private mobileMoveX = 0;
  private mobileMoveY = 0;
  private mobileSprint = false;

  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onPauseToggle: () => void;
  private onGlobeToggle: () => void;
  private onGameStart: () => void;
  private onCameraChange: (mode: WorldSettings['cameraMode']) => void;
  private onOpenPlace: (kind: 'market' | 'store' | 'home') => void;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onPauseToggle: () => void,
    onGlobeToggle: () => void,
    onGameStart: () => void,
    onCameraChange: (mode: WorldSettings['cameraMode']) => void,
    onOpenPlace: (kind: 'market' | 'store' | 'home') => void,
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onPauseToggle = onPauseToggle;
    this.onGlobeToggle = onGlobeToggle;
    this.onGameStart = onGameStart;
    this.onCameraChange = onCameraChange;
    this.onOpenPlace = onOpenPlace;

    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      58,
      window.innerWidth / window.innerHeight,
      0.2,
      1400,
    );

    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.world = new EarthWorld(LANDMARK_REGIONS[0]);
    this.atmosphere = new AtmosphereSystem(this.scene, this.renderer, this.textures, this.isSoftwareGl);
    this.water = new WaterSystem(this.textures, this.isSoftwareGl);
    this.scene.add(this.water.group);

    this.chunkManager = new ChunkManager(this.textures, this.isSoftwareGl);
    this.scene.add(this.chunkManager.root);

    this.civilization = new CivilizationSystem();
    this.scene.add(this.civilization.root);

    this.character = new ExplorerCharacter(this.textures);
    this.scene.add(this.character.root);

    this.wildlife = new WildlifeSystem();
    this.scene.add(this.wildlife.group);

    this.postFX = new CinematicPostFX(this.renderer, this.scene, this.camera, this.isSoftwareGl);
    this.audio = new SoundscapeEngine();

    this.loadRegion(LANDMARK_REGIONS[0]);
    this.bindEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastTime = performance.now();
    this.tick();
  }

  public startGame(): void {
    this.audio.unlock();
    this.phase = 'playing';
  }

  public setPhase(phase: GamePhase): void {
    this.phase = phase;
    if (phase !== 'playing') {
      this.keys.clear();
      this.dragging = false;
    }
  }

  public applySettings(next: WorldSettings): void {
    this.settings = { ...next };
    this.postFX.setPreset(next.colorGrade);
    this.water.setPlanarReflection(next.planarReflection);
    this.atmosphere.setVolumetricEnabled(next.volumetricFog);
    this.atmosphere.setParticlesEnabled(next.particles);
    this.audio.setMuted(next.muted);
    this.character.setOutfit(next.outfit);
    this.camera.far = Math.max(1350, next.drawDistance + 650);
    this.camera.updateProjectionMatrix();
    if (next.weather !== 'auto') {
      this.activeWeather = next.weather;
    }
  }

  public setMobileInput(x: number, y: number, sprinting: boolean): void {
    this.mobileMoveX = x;
    this.mobileMoveY = y;
    this.mobileSprint = sprinting;
  }

  public triggerJumpOrGlide(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    if (this.activeVehicleId) {
      this.interact();
      return;
    }
    if (!this.grounded && !this.inWater && this.vy < 1.2) {
      this.gliding = !this.gliding;
      if (this.gliding) this.audio.playGliderDeploy();
    } else {
      this.jumpBuffer = 0.16;
    }
  }

  public interact(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    if (this.activeVehicleId) {
      const v = this.civilization.getVehicle(this.activeVehicleId);
      if (v) {
        const sideOffset = v.kind === 'ship' ? 5.6 : v.kind === 'bus' ? 3.4 : 2.6;
        const ex = v.x + Math.cos(v.yaw) * sideOffset;
        const ez = v.z - Math.sin(v.yaw) * sideOffset;
        const gh = this.world.groundHeightAt(ex, ez);
        const wl = this.world.waterLevelAt(ex, ez);
        this.playerX = ex;
        this.playerZ = ez;
        this.playerY = Math.max(gh, wl + 0.15) + 0.2;
        this.vx = 0;
        this.vy = 0;
        this.vz = 0;
        v.speed = 0;
      }
      this.activeVehicleId = null;
      this.activeVehicleKind = null;
      this.character.root.visible = true;
      this.pushHudSnapshot();
      return;
    }

    const prompt = this.civilization.findNearestInteractable(this.playerX, this.playerY, this.playerZ);
    if (!prompt) return;
    if (prompt.kind === 'home' || prompt.kind === 'market' || prompt.kind === 'store') {
      this.onOpenPlace(prompt.kind);
      return;
    }

    const veh = this.civilization.getVehicle(prompt.id);
    if (!veh) return;
    this.activeVehicleId = veh.id;
    this.activeVehicleKind = veh.kind;
    this.gliding = false;
    this.character.root.visible = false;
    this.camYaw = veh.yaw;
    this.pushHudSnapshot();
  }

  public awardCoins(amount: number): void {
    this.coins += Math.max(0, Math.round(amount));
    this.pushHudSnapshot();
  }

  public spendCoins(amount: number): boolean {
    if (this.coins < amount) return false;
    this.coins -= amount;
    this.pushHudSnapshot();
    return true;
  }

  public refillStamina(): void {
    this.stamina = 100;
    this.pushHudSnapshot();
  }

  public cycleCameraMode(): WorldSettings['cameraMode'] {
    const order: WorldSettings['cameraMode'][] = ['third', 'first', 'cine'];
    const next = order[(order.indexOf(this.settings.cameraMode) + 1) % order.length];
    this.settings.cameraMode = next;
    this.onCameraChange(next);
    return next;
  }

  public travelToRegion(regionId: string): void {
    const found = LANDMARK_REGIONS.find((r) => r.id === regionId);
    if (!found) return;
    this.landmarksVisited.add(found.id);
    this.loadRegion(found);
  }

  public travelToCoords(lat: number, lon: number): void {
    const nearest = EarthWorld.nearestRegion(lat, lon);
    this.landmarksVisited.add(nearest.id);
    this.loadRegion(nearest, lat, lon);
  }

  public teleportToLocal(dx: number, dz: number): void {
    const tx = this.playerX + dx;
    const tz = this.playerZ + dz;
    const h = Math.max(this.world.waterLevelAt(tx, tz) + 0.5, this.world.groundHeightAt(tx, tz)) + 0.25;
    this.playerX = tx;
    this.playerY = h;
    this.playerZ = tz;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.gliding = false;
    this.chunkManager.update(0.016, tx, tz, this.camera, this.world, this.settings);
    this.atmosphere.spawnBurst(tx, h + 0.4, tz, 16, 3.2, 4.0);
    this.pushHudSnapshot();
  }

  public teleportToWaterfall(): void {
    if (!this.world.region.hasWaterfall) return;
    const wf = this.world.waterfall;
    const tx = wf.x + 8;
    const tz = wf.z + 24;
    const h = Math.max(this.world.waterLevelAt(tx, tz) + 0.6, this.world.groundHeightAt(tx, tz)) + 0.25;
    this.playerX = tx;
    this.playerY = h;
    this.playerZ = tz;
    this.camYaw = Math.atan2(wf.x - tx, wf.z - tz);
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.gliding = false;
    this.pushHudSnapshot();
  }

  public teleportToPeak(): void {
    let bestX = this.playerX;
    let bestZ = this.playerZ;
    let bestY = -999;
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      for (const r of [40, 80, 125]) {
        const px = this.playerX + Math.cos(ang) * r;
        const pz = this.playerZ + Math.sin(ang) * r;
        const py = this.world.groundHeightAt(px, pz);
        if (py > bestY) {
          bestY = py;
          bestX = px;
          bestZ = pz;
        }
      }
    }
    this.playerX = bestX;
    this.playerY = bestY + 0.3;
    this.playerZ = bestZ;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.gliding = false;
    this.chunkManager.update(0.016, bestX, bestZ, this.camera, this.world, this.settings);
    this.pushHudSnapshot();
  }

  public getLocalMapSnapshot(radius = 120, grid = 28): {
    heights: number[];
    waterLevel: number;
    grid: number;
    radius: number;
    playerX: number;
    playerZ: number;
    waterfallDx: number | null;
    waterfallDz: number | null;
  } {
    const heights: number[] = [];
    for (let gz = 0; gz < grid; gz++) {
      for (let gx = 0; gx < grid; gx++) {
        const dx = ((gx / (grid - 1)) * 2 - 1) * radius;
        const dz = ((gz / (grid - 1)) * 2 - 1) * radius;
        heights.push(this.world.groundHeightAt(this.playerX + dx, this.playerZ + dz));
      }
    }
    return {
      heights,
      waterLevel: this.world.region.waterLevel,
      grid,
      radius,
      playerX: this.playerX,
      playerZ: this.playerZ,
      waterfallDx: this.world.region.hasWaterfall ? this.world.waterfall.x - this.playerX : null,
      waterfallDz: this.world.region.hasWaterfall ? this.world.waterfall.z - this.playerZ : null,
    };
  }

  public resetSpawn(): void {
    const sp = this.world.spawnPosition();
    this.playerX = sp.x;
    this.playerY = sp.y;
    this.playerZ = sp.z;
    this.playerYaw = sp.yaw;
    this.camYaw = sp.yaw;
    this.camPitch = 0.22;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.gliding = false;
    this.chunkManager.update(0.016, sp.x, sp.z, this.camera, this.world, this.settings);
  }

  private loadRegion(region: RegionBiomeProfile, customLat?: number, customLon?: number): void {
    this.world.setRegion(region, customLat, customLon);
    this.atmosphere.syncRegion(region.fogColor, region.hasAurora);
    this.water.syncRegion(this.world);
    this.wildlife.syncRegion(this.world);

    if (this.settings.weather === 'auto') {
      this.activeWeather = region.defaultWeather;
    }
    this.settings.timeOfDay = region.defaultTime;

    const sp = this.world.spawnPosition();
    this.playerX = sp.x;
    this.playerY = sp.y;
    this.playerZ = sp.z;
    this.playerYaw = sp.yaw;
    this.camYaw = sp.yaw + 0.08;
    this.camPitch = 0.16;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.activeVehicleId = null;
    this.activeVehicleKind = null;
    this.character.root.visible = true;
    this.gliding = false;
    this.stamina = 100;

    this.chunkManager.syncRegion(this.world);
    this.civilization.syncRegion(this.world, this.isSoftwareGl);
    this.chunkManager.update(0.016, sp.x, sp.z, this.camera, this.world, this.settings);
    this.pushHudSnapshot();
  }

  // World Partitioning & Instanced Scenery are managed dynamically by ChunkManager.

  private bindEvents(): void {
    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.postFX.resize(w, h);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (this.phase === 'title' && (code === 'Enter' || code === 'Space')) {
        this.startGame();
        this.onGameStart();
        return;
      }
      if (code === 'Escape') {
        this.onPauseToggle();
        return;
      }
      if (code === 'KeyM' && !e.repeat) {
        this.onGlobeToggle();
        return;
      }
      if (code === 'KeyV' && !e.repeat && this.phase === 'playing') {
        const order: WorldSettings['cameraMode'][] = ['third', 'first', 'cine'];
        const next = order[(order.indexOf(this.settings.cameraMode) + 1) % order.length];
        this.settings.cameraMode = next;
        this.onCameraChange(next);
        return;
      }
      if (code === 'KeyF' && !e.repeat && this.phase === 'playing') {
        this.interact();
        return;
      }
      if (code === 'KeyG' && !e.repeat && this.phase === 'playing' && !this.grounded && !this.inWater) {
        this.gliding = !this.gliding;
        if (this.gliding) this.audio.playGliderDeploy();
      }
      if (code === 'Space' && !e.repeat && this.phase === 'playing') {
        if (!this.grounded && !this.inWater && this.vy < 1.2) {
          this.gliding = !this.gliding;
          if (this.gliding) this.audio.playGliderDeploy();
        } else {
          this.jumpBuffer = 0.16;
        }
      }
      this.keys.add(code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };
    const onBlur = () => {
      this.keys.clear();
      this.dragging = false;
      this.lookPointerId = null;
    };

    const el = this.renderer.domElement;
    const onPointerDown = (e: PointerEvent) => {
      if (this.phase !== 'playing') return;
      if (e.target !== el) return;
      // Ignore if another finger is already driving the camera
      if (this.lookPointerId !== null) return;
      this.audio.unlock();
      this.dragging = true;
      this.lookPointerId = e.pointerId;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture unsupported
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!this.dragging || this.phase !== 'playing') return;
      if (e.pointerId !== this.lookPointerId) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      const sensX = e.pointerType === 'touch' ? 0.0072 : 0.0052;
      const sensY = e.pointerType === 'touch' ? 0.0056 : 0.0042;
      this.camYaw -= dx * sensX;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * sensY, -0.35, 1.15);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId !== this.lookPointerId) return;
      this.dragging = false;
      this.lookPointerId = null;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (this.phase === 'playing') e.preventDefault();
    };
    const onWheel = (e: WheelEvent) => {
      if (this.phase !== 'playing') return;
      this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.012, 4.2, 22);
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', onPointerUp);
    el.addEventListener('pointercancel', onPointerUp);
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('wheel', onWheel, { passive: true });

    this.unbindEvents = () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointercancel', onPointerUp);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('wheel', onWheel);
    };
  }

  private unbindEvents: () => void = () => {};

  private updatePhysics(dt: number): void {
    // Dynamic Earth wind field (gusts strengthen during storms and at higher altitudes)
    const stormBoost = this.activeWeather === 'rain' ? 6.5 : this.activeWeather === 'snow' ? 4.2 : 0;
    const altBoost = Math.max(0, this.playerY) * 0.08;
    const baseAng = 0.55 + Math.sin(this.elapsed * 0.14) * 0.65;
    this.windSpeed =
      2.4 + stormBoost + altBoost + (Math.sin(this.elapsed * 0.7) * 0.5 + 0.5) * 2.2;
    this.windX = Math.cos(baseAng) * this.windSpeed;
    this.windZ = Math.sin(baseAng) * this.windSpeed;

    // Input direction relative to camera yaw (merges keyboard + mobile analog joystick)
    let fwd = 0;
    let strafe = 0;
    if (this.phase === 'playing') {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) strafe += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) strafe -= 1;
      fwd += this.mobileMoveY;
      strafe += this.mobileMoveX;
      if (this.keys.has('KeyQ')) this.camYaw += dt * 1.9;
      if (this.keys.has('KeyE')) this.camYaw -= dt * 1.9;
    }

    const inputLen = Math.hypot(fwd, strafe);
    if (inputLen > 1) {
      fwd /= inputLen;
      strafe /= inputLen;
    }

    if (this.activeVehicleId) {
      const veh = this.civilization.updateVehicle(this.activeVehicleId, dt, fwd, strafe, this.world);
      if (veh) {
        const prevX = this.playerX;
        const prevZ = this.playerZ;
        this.playerX = veh.x;
        this.playerY = veh.y;
        this.playerZ = veh.z;
        this.playerYaw = veh.yaw;
        this.vx = Math.sin(veh.yaw) * veh.speed;
        this.vz = Math.cos(veh.yaw) * veh.speed;
        this.vy = 0;
        this.grounded = !veh.waterborne;
        this.inWater = veh.waterborne;
        this.motionState = veh.waterborne ? 'sail' : 'drive';
        this.distanceMeters += Math.hypot(this.playerX - prevX, this.playerZ - prevZ);
        if (!this.dragging && Math.abs(veh.speed) > 1.2) {
          let diff = veh.yaw - this.camYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.camYaw += diff * Math.min(1, dt * 3.5);
        }
        if (veh.waterborne && Math.abs(veh.speed) > 2.2) {
          this.stepTimer -= dt;
          if (this.stepTimer <= 0) {
            this.stepTimer = 0.18;
            this.atmosphere.spawnBurst(veh.x - Math.sin(veh.yaw) * veh.halfLen, veh.y + 0.15, veh.z - Math.cos(veh.yaw) * veh.halfLen, 5, 2.2, 1.8);
          }
        }
      }
      this.nearbyPrompt = null;
      return;
    }

    // Right-handed camera basis: forward = (sinY, cosY), right = forward × up = (-cosY, sinY)
    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const wishX = sinY * fwd - cosY * strafe;
    const wishZ = cosY * fwd + sinY * strafe;

    const wantSprint =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.mobileSprint) &&
      inputLen > 0.1 &&
      this.stamina > 6;

    const groundH = this.world.groundHeightAt(this.playerX, this.playerZ);
    const waterH = this.world.waterLevelAt(this.playerX, this.playerZ);
    const prevInWater = this.inWater;
    this.inWater = this.playerY < waterH - 0.35 && groundH < waterH - 0.25;

    if (this.inWater && !prevInWater) {
      this.gliding = false;
      this.audio.playSplash(Math.min(1.6, Math.abs(this.vy) * 0.18 + 0.5));
      this.atmosphere.spawnBurst(this.playerX, waterH + 0.1, this.playerZ, 20, 4.2, 5.2);
    }

    // Coyote time & jump buffering
    if (this.grounded || this.inWater) {
      this.coyoteTimer = 0.14;
      this.gliding = false;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    // Tuned energetic movement speeds (Walk / Sprint / Swim / Paraglide)
    const maxSpeed = this.gliding
      ? 16.5
      : this.inWater
        ? wantSprint ? 7.8 : 5.4
        : wantSprint ? 12.8 : 6.6;

    const targetVx = wishX * maxSpeed + (this.gliding ? this.windX * 0.42 : 0);
    const targetVz = wishZ * maxSpeed + (this.gliding ? this.windZ * 0.42 : 0);
    const accel = this.grounded ? 13.5 : this.inWater ? 5.8 : this.gliding ? 3.2 : 5.4;

    this.vx = THREE.MathUtils.damp(this.vx, targetVx, accel, dt);
    this.vz = THREE.MathUtils.damp(this.vz, targetVz, accel, dt);

    // Vertical forces: Gravity, Buoyancy, Paraglider Lift & Thermals
    if (this.inWater) {
      const submergence = THREE.MathUtils.clamp((waterH - this.playerY) / 1.4, 0, 1.8);
      const buoyancy = submergence * 22.0; // Archimedes upward force
      this.vy += (buoyancy - 9.81) * dt;
      this.vy *= Math.exp(-4.2 * dt); // water drag
      if (this.keys.has('Space')) this.vy = Math.max(this.vy, 5.4);
    } else if (this.gliding) {
      // Thermal updraft near the grand waterfall cliffs!
      const wfDist = Math.hypot(this.playerX - this.world.waterfall.x, this.playerZ - this.world.waterfall.z);
      const thermal = this.world.region.hasWaterfall && wfDist < 28 ? 2.4 : 0;
      const targetSink = -1.65 + thermal;
      this.vy = THREE.MathUtils.damp(this.vy, targetSink, 4.0, dt);
    } else {
      this.vy -= 21.5 * dt; // responsive adventure gravity
    }

    // Slope sliding on steep cliffs
    const slope = this.world.slopeAt(this.playerX, this.playerZ);
    if (this.grounded && slope > 0.44) {
      const n = this.world.normalAt(this.playerX, this.playerZ);
      this.vx += n.x * slope * 14 * dt;
      this.vz += n.z * slope * 14 * dt;
    }

    // Jump execution
    if (this.jumpBuffer > 0 && this.coyoteTimer > 0 && !this.inWater) {
      this.vy = 9.4;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBuffer = 0;
      this.atmosphere.spawnBurst(this.playerX, this.playerY + 0.1, this.playerZ, 8, 2.2, 2.5);
    }

    const prevX = this.playerX;
    const prevZ = this.playerZ;
    this.playerX += this.vx * dt;
    this.playerZ += this.vz * dt;
    this.playerY += this.vy * dt;

    // Ground collision + landing impact feel
    const newGroundH = this.world.groundHeightAt(this.playerX, this.playerZ);
    const wasAirborne = !this.grounded;
    if (this.playerY <= newGroundH) {
      if (wasAirborne && this.vy < -5.2) {
        this.character.triggerLandingImpact(Math.abs(this.vy));
        this.screenShake = Math.min(0.45, Math.abs(this.vy) * 0.025);
        this.audio.playFootstep(this.world.surfaceTypeAt(this.playerX, this.playerZ, newGroundH));
        this.atmosphere.spawnBurst(this.playerX, newGroundH + 0.1, this.playerZ, 12, 3.2, 3.0);
      }
      this.playerY = newGroundH;
      this.vy = 0;
      this.grounded = true;
      this.gliding = false;
    } else if (this.playerY > newGroundH + 0.22) {
      this.grounded = false;
    }

    // Track real-world distance traveled
    this.distanceMeters += Math.hypot(this.playerX - prevX, this.playerZ - prevZ);

    // Stamina drain/recovery
    if (wantSprint && !this.gliding) {
      this.stamina = Math.max(0, this.stamina - 16 * dt);
    } else {
      this.stamina = Math.min(100, this.stamina + 22 * dt);
    }

    // Character orientation & bank angle
    const horizSpeed = Math.hypot(this.vx, this.vz);
    if (horizSpeed > 0.35) {
      const targetYaw = Math.atan2(this.vx, this.vz);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 8.5);
      this.bankAngle = THREE.MathUtils.damp(this.bankAngle, THREE.MathUtils.clamp(-diff * 1.4, -1, 1), 6, dt);
    } else {
      this.bankAngle = THREE.MathUtils.damp(this.bankAngle, 0, 5, dt);
    }

    // Motion state & footstep audio
    if (this.gliding) this.motionState = 'glide';
    else if (this.inWater) this.motionState = 'swim';
    else if (!this.grounded) this.motionState = this.vy > 0 ? 'jump' : 'fall';
    else if (horizSpeed > 7.4) this.motionState = 'sprint';
    else if (horizSpeed > 0.5) this.motionState = 'walk';
    else this.motionState = 'idle';

    if (this.grounded && horizSpeed > 0.8) {
      this.stepTimer -= dt * (this.motionState === 'sprint' ? 1.65 : 1.08);
      if (this.stepTimer <= 0) {
        this.stepTimer = 0.38;
        const surf = this.world.surfaceTypeAt(this.playerX, this.playerZ, this.playerY);
        this.audio.playFootstep(surf);
        if (this.motionState === 'sprint') {
          this.atmosphere.spawnBurst(this.playerX, this.playerY + 0.08, this.playerZ, 4, 1.5, 1.8);
        }
      }
    } else if (this.inWater && horizSpeed > 1.2) {
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = 0.32;
        this.atmosphere.spawnBurst(this.playerX, waterH + 0.08, this.playerZ, 4, 1.6, 2.2);
      }
    }

    // Dynamic speed FOV kick for thrilling sprint & glide sensation
    const targetFov = this.gliding ? 65 : this.motionState === 'sprint' ? 63.5 : 58;
    if (Math.abs(this.camera.fov - targetFov) > 0.08) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5.2, dt);
      this.camera.updateProjectionMatrix();
    }

    this.character.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.character.root.rotation.y = this.playerYaw;
    const gap = Math.max(0, this.playerY - newGroundH);
    this.character.update(
      dt,
      this.elapsed,
      this.motionState,
      horizSpeed,
      this.windX,
      this.windZ,
      this.atmosphere.dayLightFactor,
      this.gliding,
      this.bankAngle,
      gap,
      this.settings.cameraMode !== 'first',
    );
    this.nearbyPrompt = this.civilization.findNearestInteractable(this.playerX, this.playerY, this.playerZ);
  }

  private updateCamera(dt: number): void {
    const k = 1 - Math.exp(-7.5 * dt);
    this.screenShake = Math.max(0, this.screenShake - dt * 1.8);

    if (this.phase === 'title') {
      // Sweeping atmospheric hero shot framing waterfall, reflective basin & explorer on ridge
      const pan = Math.sin(this.elapsed * 0.14) * 14;
      const targetPos = this.world.region.hasWaterfall
        ? _vec3.set(22 + pan * 0.7, 15.5 + Math.cos(this.elapsed * 0.18) * 1.8, 32)
        : _vec3.set(-28 + pan, 14, 38);
      this.camPos.lerp(targetPos, Math.min(1, dt * 1.6));
      const lookT = this.world.region.hasWaterfall
        ? new THREE.Vector3(0, 13, -44)
        : new THREE.Vector3(10, 4, 4);
      this.camLook.lerp(lookT, Math.min(1, dt * 1.6));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    if (this.settings.cameraMode === 'cine') {
      const orbitA = this.elapsed * 0.22;
      const desiredX = this.playerX + Math.sin(orbitA) * 16;
      const desiredZ = this.playerZ + Math.cos(orbitA) * 16;
      const desiredY = Math.max(
        this.world.groundHeightAt(desiredX, desiredZ) + 3.5,
        this.playerY + 7.5,
      );
      this.camPos.x = THREE.MathUtils.lerp(this.camPos.x, desiredX, k * 0.65);
      this.camPos.y = THREE.MathUtils.lerp(this.camPos.y, desiredY, k * 0.65);
      this.camPos.z = THREE.MathUtils.lerp(this.camPos.z, desiredZ, k * 0.65);
      this.camLook.set(this.playerX, this.playerY + 2.0, this.playerZ);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    if (this.settings.cameraMode === 'first') {
      this.camera.position.set(this.playerX, this.playerY + 1.68, this.playerZ);
      const lookX = this.playerX + Math.sin(this.camYaw) * Math.cos(this.camPitch) * 12;
      const lookY = this.playerY + 1.68 - Math.sin(this.camPitch) * 12;
      const lookZ = this.playerZ + Math.cos(this.camYaw) * Math.cos(this.camPitch) * 12;
      this.camera.lookAt(lookX, lookY, lookZ);
      return;
    }

    // Smooth 3rd-person damped spring camera with terrain collision clearance
    const activeVeh = this.activeVehicleId ? this.civilization.getVehicle(this.activeVehicleId) : null;
    const dist = activeVeh ? activeVeh.camDist : this.gliding ? this.camDist + 3.5 : this.camDist;
    const dx = -Math.sin(this.camYaw) * Math.cos(this.camPitch) * dist;
    const dz = -Math.cos(this.camYaw) * Math.cos(this.camPitch) * dist;
    const dy = Math.sin(this.camPitch) * dist + (activeVeh ? activeVeh.camHeight : 2.8);
    const desiredX = this.playerX + dx;
    const desiredZ = this.playerZ + dz;
    const groundClear = this.world.groundHeightAt(desiredX, desiredZ) + 1.6;
    const desiredY = Math.max(groundClear, this.playerY + dy);

    this.camPos.x = THREE.MathUtils.lerp(this.camPos.x, desiredX, k);
    this.camPos.y = THREE.MathUtils.lerp(this.camPos.y, desiredY, k);
    this.camPos.z = THREE.MathUtils.lerp(this.camPos.z, desiredZ, k);

    const shakeX = (Math.random() - 0.5) * this.screenShake;
    const shakeY = (Math.random() - 0.5) * this.screenShake;
    this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
    this.camLook.lerp(
      _vec3.set(
        this.playerX + Math.sin(this.camYaw) * 4,
        this.playerY + 1.85,
        this.playerZ + Math.cos(this.camYaw) * 4,
      ),
      k * 1.4,
    );
    this.camera.lookAt(this.camLook);
  }

  private pushHudSnapshot(): void {
    const ll = this.world.worldToLatLon(this.playerX, this.playerZ);
    const wfDist = this.world.region.hasWaterfall
      ? Math.hypot(this.playerX - this.world.waterfall.x, this.playerZ - this.world.waterfall.z)
      : 999;
    this.onHudUpdate({
      lat: ll.lat,
      lon: ll.lon,
      altitude: Math.round(this.playerY - this.world.region.waterLevel),
      speed: Number(Math.hypot(this.vx, this.vz).toFixed(1)),
      headingDeg: ((Math.round((this.camYaw * 180) / Math.PI) % 360) + 360) % 360,
      windSpeed: Number(this.windSpeed.toFixed(1)),
      windDirDeg: ((Math.round((Math.atan2(this.windX, this.windZ) * 180) / Math.PI) % 360) + 360) % 360,
      stamina: Math.round(this.stamina),
      motionState: this.motionState,
      activeWeather: this.activeWeather,
      timeOfDay: this.settings.timeOfDay,
      regionName: this.world.region.name,
      regionCountry: this.world.region.country,
      distanceTraveledKm: Number((this.distanceMeters / 1000).toFixed(2)),
      landmarksVisited: Array.from(this.landmarksVisited),
      surface: this.world.surfaceTypeAt(this.playerX, this.playerZ, this.playerY),
      nearWaterfall: wfDist < 34,
      inWater: this.inWater,
      gliding: this.gliding,
      activeVehicle: this.activeVehicleKind,
      nearbyPrompt: this.nearbyPrompt,
      coins: this.coins,
      fps: this.currentFps,
      engineStats: { ...this.chunkManager.stats },
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    // FPS tracking
    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (this.phase !== 'paused') {
      // Optional day/night progression
      if (this.settings.autoTime) {
        this.settings.timeOfDay = (this.settings.timeOfDay + dt * 0.18) % 24;
      }

      // Dynamic auto weather cycle
      if (this.settings.weather === 'auto') {
        this.autoWeatherTimer -= dt;
        if (this.autoWeatherTimer <= 0) {
          this.autoWeatherTimer = 32 + Math.random() * 24;
          const pool: ActiveWeather[] =
            this.world.region.id === 'patagonia'
              ? ['clear', 'snow', 'mist']
              : this.world.region.id === 'sahara'
                ? ['clear', 'clear', 'mist']
                : ['clear', 'mist', 'rain', 'snow'];
          this.activeWeather = pool[Math.floor(Math.random() * pool.length)];
        }
      }

      this.updatePhysics(dt);
      this.updateCamera(dt);

      // World partitioning, chunk streaming, multi-LOD, anti-pop-in & frustum/occlusion culling
      this.chunkManager.update(dt, this.playerX, this.playerZ, this.camera, this.world, this.settings);

      this.atmosphere.update(
        dt,
        this.elapsed,
        this.settings.timeOfDay,
        this.activeWeather,
        this.playerX,
        this.playerY,
        this.playerZ,
        this.windX,
        this.windZ,
      );
      // Couple Fog density dynamically with Draw Distance slider so horizon always hides unloaded edge smoothly
      const distFogScale = 420 / Math.max(200, this.settings.drawDistance);
      this.atmosphere.fog.density *= Math.pow(distFogScale, 0.88);
      const wl = this.atmosphere.getWeatherLevels();
      if (wl.thunderTriggered) this.audio.playThunder();

      this.civilization.update(
        dt,
        this.elapsed,
        this.world,
        this.playerX,
        this.playerZ,
        this.atmosphere.dayLightFactor,
      );

      this.water.update(
        this.elapsed,
        dt,
        this.playerX,
        this.playerZ,
        this.atmosphere.sunDir,
        this.atmosphere.sunColor,
        this.atmosphere.skyColor,
        this.atmosphere.fogColor,
        wl.fogDensity,
        this.windX,
        this.windZ,
        Math.min(1, this.windSpeed / 12),
        wl.rain,
        this.world,
        this.settings.particles,
      );

      this.wildlife.update(
        dt,
        this.elapsed,
        this.world,
        this.playerX,
        this.playerZ,
        this.windX,
        this.windZ,
      );

      const wfProx = this.world.region.hasWaterfall
        ? Math.max(0, 1 - Math.hypot(this.playerX - this.world.waterfall.x, this.playerZ - this.world.waterfall.z) / 88)
        : 0;
      this.audio.update(
        dt,
        this.windSpeed,
        Math.hypot(this.vx, this.vz),
        this.gliding,
        wfProx,
        wl.rain,
      );

      this.postFX.render(dt, this.elapsed, wl.exposureScale);
    } else {
      this.postFX.render(0.016, this.elapsed, 1.0);
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.12) {
      this.hudTimer = 0;
      this.pushHudSnapshot();
    }

    if (this.isSoftwareGl) this.afterDraw(this.tick);
    else this.frameId = requestAnimationFrame(this.tick);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.unbindEvents();
    this.chunkManager.dispose();
    this.civilization.dispose();
    this.water.dispose();
    this.atmosphere.dispose();
    this.character.dispose();
    this.wildlife.dispose();
    this.postFX.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
