import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { ProceduralTextureSet } from './textures';
import type { ActiveWeather } from './types';

interface BurstParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export class AtmosphereSystem {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly rimLight: THREE.DirectionalLight;
  public readonly fog: THREE.FogExp2;
  public readonly sunDir = new THREE.Vector3(0.4, 0.55, -0.7).normalize();
  public readonly sunColor = new THREE.Color('#fff1d0');
  public readonly skyColor = new THREE.Color('#7ca8d4');
  public readonly fogColor = new THREE.Color('#b9cad8');
  public dayLightFactor = 1.0;

  private skyMesh: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private mistGroup = new THREE.Group();
  private godRayGroup = new THREE.Group();
  private rainPoints: THREE.Points;
  private rainPositions: Float32Array;
  private snowPoints: THREE.Points;
  private snowPositions: Float32Array;
  private motePoints: THREE.Points;
  private motePositions: Float32Array;
  private burstPoints: THREE.Points;
  private burstPositions: Float32Array;
  private bursts: BurstParticle[] = [];

  private rainIntensity = 0;
  private snowIntensity = 0;
  private mistIntensity = 0.35;
  private lightningFlash = 0;
  private lightningCooldown = 9;
  private hasAurora = false;
  private baseRegionFog = new THREE.Color('#b9cad8');
  private volumetricEnabled = true;
  private particlesEnabled = true;
  private isSoftwareGl: boolean;

  constructor(
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    textures: ProceduralTextureSet,
    isSoftwareGl: boolean,
  ) {
    this.isSoftwareGl = isSoftwareGl;

    // 1. Procedural HDRI-equivalent Environment Lighting via RoomEnvironment + PMREMGenerator
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // 2. Balanced Warm/Cool 3-point Outdoor Rig (<= 1 shadow caster)
    this.sunLight = new THREE.DirectionalLight('#fff1d0', 2.8);
    this.sunLight.castShadow = !isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const d = 64;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 220;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.sunLight.shadow.radius = 3.5;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight('#92bce6', '#4a4332', 0.92);
    scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight('#9dc2e6', 0.55);
    this.rimLight.position.set(-40, 22, 60);
    scene.add(this.rimLight);

    // 3. Horizon-matched Exponential Fog
    this.fog = new THREE.FogExp2('#b9cad8', 0.0038);
    scene.fog = this.fog;

    // 4. Custom GLSL Atmospheric Scattering Sky Dome (sun halo, clouds, moon, stars, aurora)
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: this.sunDir.clone() },
        uZenithColor: { value: new THREE.Color('#275996') },
        uHorizonColor: { value: new THREE.Color('#c7d9e8') },
        uSunColor: { value: new THREE.Color('#fff2d2') },
        uNightFactor: { value: 0.0 },
        uStormFactor: { value: 0.0 },
        uAuroraFactor: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform float uNightFactor;
        uniform float uStormFactor;
        uniform float uAuroraFactor;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p *= 2.06;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uZenithColor, pow(h, 0.55));

          // Mie forward scatter glow + sun disc
          float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
          float halo = pow(sunAmt, 9.0) * 0.42 * (1.0 - uStormFactor * 0.65);
          float disc = smoothstep(0.9985, 0.9994, sunAmt) * (1.0 - uStormFactor * 0.85) * (1.0 - uNightFactor);
          col += uSunColor * (halo + disc * 3.0);

          // Moon opposite the sun at night
          float moonAmt = max(dot(dir, normalize(-uSunDir)), 0.0);
          float moonDisc = smoothstep(0.9988, 0.9994, moonAmt) * uNightFactor;
          col += vec3(0.85, 0.9, 1.0) * (moonDisc * 1.4 + pow(moonAmt, 36.0) * 0.16 * uNightFactor);

          // Layered drifting volumetric clouds
          if (dir.y > 0.02) {
            vec2 cUv = dir.xz / (dir.y + 0.16) * 1.45 + vec2(uTime * 0.014, uTime * 0.008);
            float c1 = fbm(cUv);
            float c2 = fbm(cUv * 2.2 - vec2(uTime * 0.009, 0.0));
            float coverage = mix(0.46, 0.22, uStormFactor);
            float cloud = smoothstep(coverage, coverage + 0.34, c1 * 0.72 + c2 * 0.32);
            float horizonFade = smoothstep(0.02, 0.24, dir.y);
            vec3 cloudLit = mix(vec3(0.96, 0.97, 0.99), uSunColor, pow(sunAmt, 4.0) * 0.45);
            vec3 cloudDark = mix(vec3(0.55, 0.62, 0.72), vec3(0.24, 0.28, 0.34), uStormFactor);
            vec3 cloudCol = mix(cloudDark, cloudLit, clamp(c2 * 1.35 * (1.0 - uNightFactor * 0.82), 0.1, 1.0));
            col = mix(col, cloudCol, cloud * horizonFade * (0.62 + uStormFactor * 0.28));
          }

          // Twinkling stars at night
          if (uNightFactor > 0.08 && dir.y > 0.05) {
            vec2 sUv = floor(dir.xz / (dir.y + 0.2) * 190.0);
            float st = hash21(sUv);
            if (st > 0.994) {
              float twinkle = 0.6 + 0.4 * sin(uTime * 3.0 + st * 400.0);
              col += vec3(0.9, 0.94, 1.0) * twinkle * uNightFactor * (1.0 - uStormFactor * 0.9) * smoothstep(0.05, 0.28, dir.y);
            }
          }

          // Northern/Southern Aurora Borealis ribbons at night
          if (uAuroraFactor > 0.05 && dir.y > 0.08) {
            vec2 aUv = dir.xz / (dir.y + 0.25);
            float wave = sin(aUv.x * 2.2 + uTime * 0.32) * 0.5 + sin(aUv.x * 4.5 - uTime * 0.21) * 0.25;
            float ribbon = smoothstep(0.45, 0.0, abs(aUv.y - 0.55 - wave * 0.35));
            float shimmer = fbm(vec2(aUv.x * 3.0, uTime * 0.12));
            vec3 aurCol = mix(vec3(0.18, 0.92, 0.56), vec3(0.32, 0.58, 0.98), clamp(aUv.y * 0.7, 0.0, 1.0));
            col += aurCol * ribbon * shimmer * uAuroraFactor * smoothstep(0.08, 0.32, dir.y) * 0.65;
          }

          // Sub-horizon ground bounce match
          if (dir.y < 0.0) {
            col = mix(uHorizonColor, uHorizonColor * 0.55, clamp(-dir.y * 3.0, 0.0, 1.0));
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(1150, 32, 20), this.skyMat);
    this.skyMesh.frustumCulled = false;
    scene.add(this.skyMesh);

    // 5. Volumetric Fog Mist Ribbons drifting through the valley
    scene.add(this.mistGroup);
    const mistMat = new THREE.MeshBasicMaterial({
      map: textures.softParticle,
      color: '#dce9f2',
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(58, 18), mistMat);
      m.position.set(
        ((i % 5) - 2) * 38,
        5 + (i % 3) * 6,
        -52 + Math.floor(i / 5) * 34,
      );
      m.rotation.y = (i * 0.6) % Math.PI;
      this.mistGroup.add(m);
    }

    // 6. Volumetric God-Ray Light Shafts slanting from sun through valley gorge
    scene.add(this.godRayGroup);
    const rayMat = new THREE.MeshBasicMaterial({
      map: textures.godRayBeam,
      color: '#ffebd0',
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 6; i++) {
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(24, 96), rayMat);
      beam.position.set((i - 2.5) * 18, 34, -36 + (i % 2) * 14);
      beam.rotation.z = -0.34;
      this.godRayGroup.add(beam);
    }

    // 7. Rain particle field around player
    const rainCount = 900;
    this.rainPositions = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      this.rainPositions[i * 3] = (Math.random() - 0.5) * 90;
      this.rainPositions[i * 3 + 1] = Math.random() * 44;
      this.rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainPoints = new THREE.Points(
      rainGeo,
      new THREE.PointsMaterial({
        map: textures.rainStreak,
        color: '#d4e6f7',
        size: 1.55,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    this.rainPoints.frustumCulled = false;
    scene.add(this.rainPoints);

    // 8. Snow particle field around player
    const snowCount = 700;
    this.snowPositions = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      this.snowPositions[i * 3] = (Math.random() - 0.5) * 92;
      this.snowPositions[i * 3 + 1] = Math.random() * 40;
      this.snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 92;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    this.snowPoints = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({
        map: textures.softParticle,
        color: '#f7fbff',
        size: 0.72,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    this.snowPoints.frustumCulled = false;
    scene.add(this.snowPoints);

    // 9. Ambient golden motes / twilight fireflies
    const moteCount = 90;
    this.motePositions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      this.motePositions[i * 3] = (Math.random() - 0.5) * 56;
      this.motePositions[i * 3 + 1] = 1 + Math.random() * 14;
      this.motePositions[i * 3 + 2] = (Math.random() - 0.5) * 56;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(this.motePositions, 3));
    this.motePoints = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({
        map: textures.softParticle,
        color: '#ffe5a3',
        size: 0.45,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.motePoints.frustumCulled = false;
    scene.add(this.motePoints);

    // 10. Pooled dust / water splash burst particles
    const burstCount = 120;
    this.burstPositions = new Float32Array(burstCount * 3);
    for (let i = 0; i < burstCount; i++) {
      this.bursts.push({ x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 1, maxLife: 1 });
      this.burstPositions[i * 3 + 1] = -999;
    }
    const burstGeo = new THREE.BufferGeometry();
    burstGeo.setAttribute('position', new THREE.BufferAttribute(this.burstPositions, 3));
    this.burstPoints = new THREE.Points(
      burstGeo,
      new THREE.PointsMaterial({
        map: textures.softParticle,
        color: '#ebf5fc',
        size: 0.9,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
      }),
    );
    this.burstPoints.frustumCulled = false;
    scene.add(this.burstPoints);
  }

  public syncRegion(fogHex: string, hasAurora: boolean): void {
    this.baseRegionFog.set(fogHex);
    this.hasAurora = hasAurora;
  }

  public setVolumetricEnabled(enabled: boolean): void {
    this.volumetricEnabled = enabled;
    this.mistGroup.visible = enabled;
    this.godRayGroup.visible = enabled;
  }

  public setParticlesEnabled(enabled: boolean): void {
    this.particlesEnabled = enabled;
    this.rainPoints.visible = enabled;
    this.snowPoints.visible = enabled;
    this.motePoints.visible = enabled;
    this.burstPoints.visible = enabled;
  }

  public spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    spread: number,
    upSpeed: number,
  ): void {
    if (!this.particlesEnabled) return;
    let spawned = 0;
    for (let i = 0; i < this.bursts.length && spawned < count; i++) {
      const p = this.bursts[i];
      if (p.life >= p.maxLife) {
        p.x = x + (Math.random() - 0.5) * 0.6;
        p.y = y + Math.random() * 0.25;
        p.z = z + (Math.random() - 0.5) * 0.6;
        const ang = Math.random() * Math.PI * 2;
        const spd = (0.4 + Math.random() * 0.8) * spread;
        p.vx = Math.cos(ang) * spd;
        p.vy = (0.5 + Math.random() * 0.9) * upSpeed;
        p.vz = Math.sin(ang) * spd;
        p.life = 0;
        p.maxLife = 0.45 + Math.random() * 0.45;
        spawned++;
      }
    }
  }

  public getWeatherLevels(): {
    rain: number;
    snow: number;
    fogDensity: number;
    exposureScale: number;
    thunderTriggered: boolean;
  } {
    const thunder = this.lightningFlash > 0.92;
    return {
      rain: this.rainIntensity,
      snow: this.snowIntensity,
      fogDensity: this.fog.density,
      exposureScale: 1 - this.rainIntensity * 0.16 - this.snowIntensity * 0.08 + this.lightningFlash * 0.45,
      thunderTriggered: thunder,
    };
  }

  public update(
    dt: number,
    time: number,
    timeOfDay: number,
    activeWeather: ActiveWeather,
    playerX: number,
    playerY: number,
    playerZ: number,
    windX: number,
    windZ: number,
  ): void {
    const k = 1 - Math.exp(-1.6 * dt);

    // Smooth weather blending
    const tRain = activeWeather === 'rain' ? 1 : 0;
    const tSnow = activeWeather === 'snow' ? 1 : 0;
    const tMist = activeWeather === 'mist' ? 1 : activeWeather === 'rain' ? 0.55 : activeWeather === 'snow' ? 0.6 : 0.22;
    this.rainIntensity = THREE.MathUtils.lerp(this.rainIntensity, tRain, k);
    this.snowIntensity = THREE.MathUtils.lerp(this.snowIntensity, tSnow, k);
    this.mistIntensity = THREE.MathUtils.lerp(this.mistIntensity, tMist, k);

    const stormFactor = Math.max(this.rainIntensity, this.snowIntensity * 0.72);

    // Lightning during rainstorms
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);
    if (this.rainIntensity > 0.65) {
      this.lightningCooldown -= dt;
      if (this.lightningCooldown <= 0) {
        this.lightningFlash = 1.0;
        this.lightningCooldown = 8 + Math.random() * 14;
      }
    }

    // Solar elevation arc across 24 hours
    const solarAngle = ((timeOfDay - 6) / 12) * Math.PI; // 0 = sunrise, PI/2 = noon, PI = sunset
    const sunElev = Math.sin(solarAngle);
    const sunAz = Math.cos(solarAngle);
    this.sunDir.set(sunAz * 0.72, Math.max(-0.5, sunElev * 0.92), -0.58).normalize();

    const dayAmt = THREE.MathUtils.smoothstep(sunElev, -0.14, 0.24);
    const goldenAmt = Math.max(0, 1 - Math.abs(sunElev - 0.14) / 0.26) * (1 - stormFactor * 0.5);
    const nightAmt = 1 - dayAmt;
    this.dayLightFactor = dayAmt;

    // Color temperature ramps (warm sunrise/sunset, crisp noon, moonlit blue night)
    const noonZenith = new THREE.Color('#2862a8');
    const sunsetZenith = new THREE.Color('#3a4876');
    const nightZenith = new THREE.Color('#091326');
    const zenith = noonZenith
      .clone()
      .lerp(sunsetZenith, goldenAmt * 0.75)
      .lerp(nightZenith, nightAmt)
      .lerp(new THREE.Color('#4d5866'), stormFactor * 0.65);

    const noonHorizon = this.baseRegionFog.clone();
    const sunsetHorizon = new THREE.Color('#e8a36c');
    const nightHorizon = new THREE.Color('#14243d');
    const horizon = noonHorizon
      .clone()
      .lerp(sunsetHorizon, goldenAmt * 0.72)
      .lerp(nightHorizon, nightAmt)
      .lerp(new THREE.Color('#7c8791'), stormFactor * 0.58);

    this.skyColor.copy(horizon);
    this.fogColor.copy(horizon);
    this.fog.color.copy(horizon);
    this.fog.density = 0.0028 + this.mistIntensity * 0.0044 + stormFactor * 0.0022;

    const sunWarm = new THREE.Color('#fff5dc').lerp(new THREE.Color('#ffad61'), goldenAmt * 0.85);
    const moonCol = new THREE.Color('#8daed6');
    this.sunColor.copy(sunWarm).lerp(moonCol, nightAmt);

    // Light rig follows player with tight shadow frustum
    const lightDir = nightAmt > 0.6 ? this.sunDir.clone().negate() : this.sunDir;
    this.sunLight.position.set(
      playerX + lightDir.x * 95,
      playerY + Math.max(18, lightDir.y * 95),
      playerZ + lightDir.z * 95,
    );
    this.sunLight.target.position.set(playerX, playerY, playerZ);
    this.sunLight.color.copy(this.sunColor);
    const baseSunInt = THREE.MathUtils.lerp(0.65, 2.95, dayAmt) * (1 - stormFactor * 0.42);
    this.sunLight.intensity = baseSunInt + this.lightningFlash * 3.5;

    this.hemiLight.color.copy(zenith).lerp(new THREE.Color('#c8dcf0'), 0.45);
    this.hemiLight.groundColor.set(nightAmt > 0.6 ? '#1c2430' : '#4a4536');
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.32, 0.96, dayAmt);

    // Keep sky dome centered on camera/player
    this.skyMesh.position.set(playerX, playerY, playerZ);
    this.skyMat.uniforms.uTime.value = time;
    this.skyMat.uniforms.uSunDir.value.copy(this.sunDir);
    this.skyMat.uniforms.uZenithColor.value.copy(zenith);
    this.skyMat.uniforms.uHorizonColor.value.copy(horizon);
    this.skyMat.uniforms.uSunColor.value.copy(this.sunColor);
    this.skyMat.uniforms.uNightFactor.value = nightAmt;
    this.skyMat.uniforms.uStormFactor.value = stormFactor;
    this.skyMat.uniforms.uAuroraFactor.value = this.hasAurora ? nightAmt * (1 - stormFactor * 0.6) : 0;

    // Volumetric mist drift & god rays
    if (this.volumetricEnabled) {
      this.mistGroup.visible = true;
      for (let i = 0; i < this.mistGroup.children.length; i++) {
        const m = this.mistGroup.children[i] as THREE.Mesh;
        m.position.x += (windX * 0.4 + Math.sin(time * 0.1 + i) * 0.45) * dt;
        if (m.position.x > 110) m.position.x = -110;
        if (m.position.x < -110) m.position.x = 110;
        (m.material as THREE.MeshBasicMaterial).opacity =
          (0.05 + this.mistIntensity * 0.16) * (0.55 + dayAmt * 0.45);
        (m.material as THREE.MeshBasicMaterial).color.copy(horizon);
      }

      this.godRayGroup.visible = dayAmt > 0.18 && !this.isSoftwareGl;
      for (let i = 0; i < this.godRayGroup.children.length; i++) {
        const beam = this.godRayGroup.children[i] as THREE.Mesh;
        beam.rotation.z = -this.sunDir.x * 0.55;
        const bm = beam.material as THREE.MeshBasicMaterial;
        bm.color.copy(this.sunColor);
        bm.opacity = (0.04 + goldenAmt * 0.12 + this.mistIntensity * 0.08) * (1 - stormFactor * 0.72) * dayAmt;
      }
    }

    // Weather particles wrapped tightly in a box around the player
    if (this.particlesEnabled) {
      this.rainPoints.visible = this.rainIntensity > 0.02;
      if (this.rainPoints.visible) {
        (this.rainPoints.material as THREE.PointsMaterial).opacity = this.rainIntensity * 0.68;
        const arr = this.rainPositions;
        for (let i = 0; i < arr.length; i += 3) {
          arr[i] += windX * 2.2 * dt;
          arr[i + 1] -= 38 * dt;
          arr[i + 2] += windZ * 2.2 * dt;
          if (arr[i + 1] < playerY - 12) arr[i + 1] = playerY + 32;
          if (arr[i] - playerX > 45) arr[i] -= 90;
          if (arr[i] - playerX < -45) arr[i] += 90;
          if (arr[i + 2] - playerZ > 45) arr[i + 2] -= 90;
          if (arr[i + 2] - playerZ < -45) arr[i + 2] += 90;
        }
        (this.rainPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }

      this.snowPoints.visible = this.snowIntensity > 0.02;
      if (this.snowPoints.visible) {
        (this.snowPoints.material as THREE.PointsMaterial).opacity = this.snowIntensity * 0.85;
        const arr = this.snowPositions;
        for (let i = 0; i < arr.length; i += 3) {
          arr[i] += (windX * 0.9 + Math.sin(time * 1.4 + i) * 1.2) * dt;
          arr[i + 1] -= (2.8 + (i % 5) * 0.25) * dt;
          arr[i + 2] += (windZ * 0.9 + Math.cos(time * 1.1 + i) * 1.1) * dt;
          if (arr[i + 1] < playerY - 10) arr[i + 1] = playerY + 28;
          if (arr[i] - playerX > 46) arr[i] -= 92;
          if (arr[i] - playerX < -46) arr[i] += 92;
          if (arr[i + 2] - playerZ > 46) arr[i + 2] -= 92;
          if (arr[i + 2] - playerZ < -46) arr[i + 2] += 92;
        }
        (this.snowPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }

      // Floating pollen / fireflies
      const mMat = this.motePoints.material as THREE.PointsMaterial;
      mMat.color.set(nightAmt > 0.45 ? '#b8ff9a' : '#ffe9b0');
      mMat.opacity = nightAmt > 0.45 ? 0.78 : 0.34 * (1 - stormFactor);
      const mArr = this.motePositions;
      for (let i = 0; i < mArr.length; i += 3) {
        mArr[i] += (Math.sin(time * 0.6 + i) * 0.7 + windX * 0.12) * dt;
        mArr[i + 1] += Math.cos(time * 0.9 + i * 0.7) * 0.35 * dt;
        mArr[i + 2] += (Math.cos(time * 0.5 + i) * 0.7 + windZ * 0.12) * dt;
        if (mArr[i] - playerX > 28) mArr[i] -= 56;
        if (mArr[i] - playerX < -28) mArr[i] += 56;
        if (mArr[i + 2] - playerZ > 28) mArr[i + 2] -= 56;
        if (mArr[i + 2] - playerZ < -28) mArr[i + 2] += 56;
        if (mArr[i + 1] < playerY - 2) mArr[i + 1] = playerY + 8;
        if (mArr[i + 1] > playerY + 12) mArr[i + 1] = playerY + 1;
      }
      (this.motePoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      // Pooled dust / water splash bursts
      for (let i = 0; i < this.bursts.length; i++) {
        const p = this.bursts[i];
        const idx = i * 3;
        if (p.life < p.maxLife) {
          p.life += dt;
          p.vy -= 9.8 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          this.burstPositions[idx] = p.x;
          this.burstPositions[idx + 1] = p.y;
          this.burstPositions[idx + 2] = p.z;
        } else {
          this.burstPositions[idx + 1] = -999;
        }
      }
      (this.burstPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  public dispose(): void {
    this.skyMesh.geometry.dispose();
    this.skyMat.dispose();
    this.rainPoints.geometry.dispose();
    (this.rainPoints.material as THREE.Material).dispose();
    this.snowPoints.geometry.dispose();
    (this.snowPoints.material as THREE.Material).dispose();
    this.motePoints.geometry.dispose();
    (this.motePoints.material as THREE.Material).dispose();
    this.burstPoints.geometry.dispose();
    (this.burstPoints.material as THREE.Material).dispose();
  }
}
