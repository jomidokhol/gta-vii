import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { ProceduralTextureSet } from './textures';
import type { EarthWorld } from './world';

interface SprayParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
}

export class WaterSystem {
  public readonly group = new THREE.Group();
  private reflector: Reflector | null = null;
  private waterMesh: THREE.Mesh;
  private waterMat: THREE.ShaderMaterial;
  private upperStreamMesh: THREE.Mesh;
  private waterfallGroup = new THREE.Group();
  private waterfallCurtains: THREE.ShaderMaterial[] = [];
  private plungeRings: THREE.Mesh[] = [];
  private sprayPoints: THREE.Points;
  private sprayPositions: Float32Array;
  private sprayParticles: SprayParticle[] = [];
  private reflectionEnabled = true;

  constructor(
    textures: ProceduralTextureSet,
    isSoftwareGl: boolean,
  ) {
    this.group.name = 'water-system';

    // 1. True Planar Reflection mirror plane directly beneath translucent water shader
    const reflGeo = new THREE.PlaneGeometry(1200, 1200);
    const rtSize = isSoftwareGl ? 256 : 512;
    this.reflector = new Reflector(reflGeo, {
      clipBias: 0.004,
      textureWidth: rtSize,
      textureHeight: rtSize,
      color: 0x7e97a3,
    });
    this.reflector.rotation.x = -Math.PI / 2;
    this.reflector.position.y = -0.04;
    this.reflector.name = 'planar-water-reflector';
    this.group.add(this.reflector);

    // 2. Custom GLSL translucent animated water surface (Gerstner ripples, Fresnel, sun glints, flow)
    const waterGeo = new THREE.PlaneGeometry(1200, 1200, 112, 112);
    this.waterMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.4, 0.55, -0.7).normalize() },
        uSunColor: { value: new THREE.Color('#fff2d4') },
        uDeepColor: { value: new THREE.Color('#0e3c4c') },
        uShallowColor: { value: new THREE.Color('#2d7f89') },
        uSkyColor: { value: new THREE.Color('#b9cad8') },
        uFogColor: { value: new THREE.Color('#b9cad8') },
        uFogDensity: { value: 0.0042 },
        uNormalMap: { value: textures.waterNormal },
        uWindStrength: { value: 0.35 },
        uReflectAlpha: { value: 0.58 },
        uRainRipple: { value: 0.0 },
        uWaterfallPos: { value: new THREE.Vector3(0, 0, -56) },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uWindStrength;
        varying vec3 vWorldPos;
        varying vec2 vUv;
        varying float vWaveH;

        void main() {
          vUv = uv;
          vec3 p = position;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          float amp = 0.08 + uWindStrength * 0.22;
          float w1 = sin(wp.x * 0.14 + uTime * 1.45) * cos(wp.z * 0.11 + uTime * 1.1) * amp;
          float w2 = sin(wp.x * 0.31 - wp.z * 0.27 + uTime * 2.1) * amp * 0.42;
          float w3 = cos(wp.z * 0.52 + uTime * 2.9) * amp * 0.18;
          float h = w1 + w2 + w3;
          p.z += h; // Plane rotated -PI/2 around X
          vWaveH = h;
          vec4 finalWp = modelMatrix * vec4(p, 1.0);
          vWorldPos = finalWp.xyz;
          gl_Position = projectionMatrix * viewMatrix * finalWp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSkyColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform sampler2D uNormalMap;
        uniform float uReflectAlpha;
        uniform float uRainRipple;
        uniform vec3 uWaterfallPos;

        varying vec3 vWorldPos;
        varying vec2 vUv;
        varying float vWaveH;

        void main() {
          vec2 flowUv1 = vWorldPos.xz * 0.042 + vec2(0.015, -0.055) * uTime;
          vec2 flowUv2 = vWorldPos.xz * 0.086 + vec2(-0.022, -0.095) * uTime;
          vec3 n1 = texture2D(uNormalMap, flowUv1).xyz * 2.0 - 1.0;
          vec3 n2 = texture2D(uNormalMap, flowUv2).xyz * 2.0 - 1.0;
          vec3 nrm = normalize(vec3((n1.x + n2.x) * 0.42, 1.0, (n1.y + n2.y) * 0.42));

          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float ndv = clamp(dot(nrm, viewDir), 0.0, 1.0);
          float fresnel = pow(1.0 - ndv, 3.2);

          // Blend deep ocean / turquoise shallow tint
          float distFromCenter = length(vWorldPos.xz);
          float shallowMask = 1.0 - smoothstep(18.0, 95.0, distFromCenter);
          vec3 baseCol = mix(uDeepColor, uShallowColor, shallowMask * 0.55 + clamp(vWaveH * 1.4, 0.0, 0.35));

          // Sky bounce + planar reflector visibility modulation
          vec3 reflSky = mix(uSkyColor * 0.82, uSunColor, pow(max(dot(reflect(-viewDir, nrm), uSunDir), 0.0), 6.0) * 0.35);
          vec3 col = mix(baseCol, reflSky, fresnel * 0.58);

          // Crisp PBR specular sun glint across wave crests
          vec3 halfVec = normalize(uSunDir + viewDir);
          float spec = pow(max(dot(nrm, halfVec), 0.0), 190.0) * 2.8;
          float specSoft = pow(max(dot(nrm, halfVec), 0.0), 28.0) * 0.25;
          col += uSunColor * (spec + specSoft);

          // Whitewater foam near waterfall plunge pool
          float wfDist = length(vWorldPos.xz - uWaterfallPos.xz);
          float foamRing = exp(-wfDist * wfDist / 210.0);
          float foamNoise = texture2D(uNormalMap, vWorldPos.xz * 0.16 - vec2(0.0, uTime * 0.28)).r;
          float foam = smoothstep(0.32, 0.85, foamRing * 1.25 + foamNoise * 0.35 * foamRing);
          col = mix(col, vec3(0.92, 0.96, 0.99), foam * 0.82);

          // Rain impact shimmer rings
          if (uRainRipple > 0.02) {
            vec2 rCell = fract(vWorldPos.xz * 0.65) - 0.5;
            float rPhase = fract(uTime * 1.7 + sin(dot(floor(vWorldPos.xz * 0.65), vec2(12.9, 78.2))) * 437.5);
            float rDist = abs(length(rCell) - rPhase * 0.45);
            float ring = smoothstep(0.04, 0.0, rDist) * (1.0 - rPhase) * uRainRipple;
            col += vec3(0.75, 0.85, 0.92) * ring * 0.45;
          }

          // Exponential horizon fog match
          float fogDist = length(cameraPosition - vWorldPos);
          float fogAmt = 1.0 - exp(-pow(fogDist * uFogDensity, 2.0));
          col = mix(col, uFogColor, clamp(fogAmt, 0.0, 1.0));

          // Leave strong translucency at grazing-to-steep angles so true Reflector shines through!
          float alpha = mix(uReflectAlpha, 0.92, fresnel * 0.65);
          alpha = max(alpha, foam * 0.95);
          alpha = max(alpha, fogAmt * 0.95);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
    this.waterMesh.rotation.x = -Math.PI / 2;
    this.waterMesh.position.y = 0.01;
    this.waterMesh.renderOrder = 2;
    this.group.add(this.waterMesh);

    // Upper feeder stream mesh above waterfall
    const upGeo = new THREE.PlaneGeometry(18, 80);
    const upMat = new THREE.MeshStandardMaterial({
      color: '#2d7f89',
      roughness: 0.14,
      metalness: 0.35,
      normalMap: textures.waterNormal,
      transparent: true,
      opacity: 0.9,
    });
    this.upperStreamMesh = new THREE.Mesh(upGeo, upMat);
    this.upperStreamMesh.rotation.x = -Math.PI / 2;
    this.group.add(this.upperStreamMesh);

    // Waterfall cascading curtains + plunge pool foam rings
    this.group.add(this.waterfallGroup);
    this.buildWaterfallGeometry(textures);

    // Billowing waterfall mist spray particle system
    const sprayCount = 180;
    this.sprayPositions = new Float32Array(sprayCount * 3);
    for (let i = 0; i < sprayCount; i++) {
      this.sprayParticles.push({
        x: 0,
        y: -10,
        z: -60,
        vx: 0,
        vy: 0,
        vz: 0,
        life: Math.random() * 2.5,
        maxLife: 1.8 + Math.random() * 2.0,
        size: 4 + Math.random() * 6,
      });
    }
    const sprayGeo = new THREE.BufferGeometry();
    sprayGeo.setAttribute('position', new THREE.BufferAttribute(this.sprayPositions, 3));
    const sprayMat = new THREE.PointsMaterial({
      map: textures.softParticle,
      color: '#edf6fc',
      size: 7.5,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.sprayPoints = new THREE.Points(sprayGeo, sprayMat);
    this.sprayPoints.frustumCulled = false;
    this.group.add(this.sprayPoints);
  }

  private buildWaterfallGeometry(textures: ProceduralTextureSet): void {
    // 2 layered curved waterfall sheets for volumetric depth and parallax
    for (let layer = 0; layer < 2; layer++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uFoamMap: { value: textures.waterfallFoam },
          uSpeed: { value: layer === 0 ? 1.15 : 1.72 },
          uOpacity: { value: layer === 0 ? 0.92 : 0.62 },
          uSunColor: { value: new THREE.Color('#ffffff') },
          uFogColor: { value: new THREE.Color('#b9cad8') },
          uFogDensity: { value: 0.0042 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vWorldPos;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform sampler2D uFoamMap;
          uniform float uSpeed;
          uniform float uOpacity;
          uniform vec3 uSunColor;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          varying vec2 vUv;
          varying vec3 vWorldPos;

          void main() {
            vec2 uv1 = vec2(vUv.x * 1.35, vUv.y * 1.6 + uTime * uSpeed);
            vec2 uv2 = vec2(vUv.x * 2.4 + 0.37, vUv.y * 2.5 + uTime * uSpeed * 1.45);
            float f1 = texture2D(uFoamMap, uv1).r;
            float f2 = texture2D(uFoamMap, uv2).r;
            float streak = clamp(f1 * 0.72 + f2 * 0.68, 0.0, 1.0);

            // Soft horizontal edge taper so waterfall looks sculpted, not boxed
            float edge = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
            float bottomFade = smoothstep(0.0, 0.16, vUv.y);
            float crestFoam = smoothstep(0.84, 1.0, vUv.y);

            vec3 waterCol = mix(vec3(0.46, 0.74, 0.84), vec3(0.95, 0.98, 1.0), streak * 0.85 + crestFoam * 0.7);
            waterCol *= mix(vec3(0.82, 0.9, 0.96), uSunColor, 0.52);

            float fogDist = length(cameraPosition - vWorldPos);
            float fogAmt = 1.0 - exp(-pow(fogDist * uFogDensity, 2.0));
            waterCol = mix(waterCol, uFogColor, clamp(fogAmt, 0.0, 1.0));

            float alpha = (0.45 + streak * 0.55 + crestFoam * 0.45) * edge * (0.65 + bottomFade * 0.35) * uOpacity;
            gl_FragColor = vec4(waterCol, clamp(alpha, 0.0, 0.95));
          }
        `,
      });
      this.waterfallCurtains.push(mat);
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 12, 24), mat);
      sheet.name = `waterfall-curtain-${layer}`;
      this.waterfallGroup.add(sheet);
    }

    // Expanding plunge pool foam rings at bottom
    const ringMat = new THREE.MeshBasicMaterial({
      map: textures.rippleRing,
      color: '#eaf7fc',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ringMat.clone());
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 3;
      this.plungeRings.push(m);
      this.waterfallGroup.add(m);
    }
  }

  public syncRegion(world: EarthWorld): void {
    const r = world.region;
    const wl = r.waterLevel;
    this.waterMesh.position.y = wl + 0.01;
    if (this.reflector) {
      this.reflector.position.y = wl - 0.04;
    }
    this.waterMat.uniforms.uDeepColor.value.set(r.waterDeepColor);
    this.waterMat.uniforms.uShallowColor.value.set(r.waterShallowColor);

    const wf = world.waterfall;
    this.waterMat.uniforms.uWaterfallPos.value.set(wf.x, wl, wf.z + 6);
    this.waterfallGroup.visible = r.hasWaterfall;
    this.upperStreamMesh.visible = r.hasWaterfall;
    this.sprayPoints.visible = r.hasWaterfall;

    if (r.hasWaterfall) {
      this.upperStreamMesh.position.set(wf.x, wf.topY - 0.5, wf.z - 40);
      const dropH = wf.topY - wf.bottomY + 1.2;

      // Sculpt parabolic arc along vertical plane geometry
      this.waterfallGroup.children.forEach((child, idx) => {
        if (idx < 2 && child instanceof THREE.Mesh) {
          const geo = new THREE.PlaneGeometry(wf.width * (idx === 0 ? 1.0 : 0.88), dropH, 12, 24);
          const pos = geo.attributes.position as THREE.BufferAttribute;
          for (let v = 0; v < pos.count; v++) {
            const yLocal = pos.getY(v);
            const t = 1 - (yLocal + dropH / 2) / dropH; // 0 at top, 1 at bottom
            const arcZ = Math.pow(t, 0.72) * (idx === 0 ? 5.6 : 6.7) + (idx === 1 ? 0.45 : 0);
            const curveX = (pos.getX(v) / (wf.width * 0.5)) * 0.8;
            pos.setZ(v, arcZ + Math.cos(curveX) * 0.75);
          }
          geo.computeVertexNormals();
          child.geometry.dispose();
          child.geometry = geo;
          child.position.set(wf.x, wf.bottomY + dropH / 2 - 0.4, wf.z - 0.8);
          child.renderOrder = 3 + idx;
        }
      });

      this.plungeRings.forEach((ring) => {
        ring.position.set(wf.x, wl + 0.08, wf.z + 5.8);
      });
    }
  }

  public setPlanarReflection(enabled: boolean): void {
    this.reflectionEnabled = enabled;
    if (this.reflector) {
      this.reflector.visible = enabled;
    }
    this.waterMat.uniforms.uReflectAlpha.value = enabled ? 0.58 : 0.9;
  }

  public update(
    time: number,
    dt: number,
    playerX: number,
    playerZ: number,
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    skyColor: THREE.Color,
    fogColor: THREE.Color,
    fogDensity: number,
    windX: number,
    windZ: number,
    windStrength: number,
    rainIntensity: number,
    world: EarthWorld,
    particlesEnabled: boolean,
  ): void {
    // Recenter infinite ocean/lake plane smoothly under the player on quantized grid
    const snapX = Math.round(playerX / 16) * 16;
    const snapZ = Math.round(playerZ / 16) * 16;
    this.waterMesh.position.x = snapX;
    this.waterMesh.position.z = snapZ;
    if (this.reflector) {
      this.reflector.position.x = snapX;
      this.reflector.position.z = snapZ;
      this.reflector.visible = this.reflectionEnabled;
    }

    const u = this.waterMat.uniforms;
    u.uTime.value = time;
    u.uSunDir.value.copy(sunDir);
    u.uSunColor.value.copy(sunColor);
    u.uSkyColor.value.copy(skyColor);
    u.uFogColor.value.copy(fogColor);
    u.uFogDensity.value = fogDensity;
    u.uWindStrength.value = windStrength;
    u.uRainRipple.value = rainIntensity;

    // Update waterfall shader uniforms
    for (const mat of this.waterfallCurtains) {
      mat.uniforms.uTime.value = time;
      mat.uniforms.uSunColor.value.copy(sunColor);
      mat.uniforms.uFogColor.value.copy(fogColor);
      mat.uniforms.uFogDensity.value = fogDensity;
    }

    if (world.region.hasWaterfall) {
      const wf = world.waterfall;
      // Expanding plunge pool ripples
      for (let i = 0; i < this.plungeRings.length; i++) {
        const ring = this.plungeRings[i];
        const phase = (time * 0.42 + i / this.plungeRings.length) % 1;
        const scale = 12 + phase * 34;
        ring.scale.set(scale, scale * 0.72, 1);
        const mat = ring.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.sin(phase * Math.PI) * 0.5;
      }

      // Billowing mist spray particles
      this.sprayPoints.visible = particlesEnabled;
      if (particlesEnabled) {
        for (let i = 0; i < this.sprayParticles.length; i++) {
          const p = this.sprayParticles[i];
          p.life += dt;
          if (p.life >= p.maxLife) {
            p.life = 0;
            p.maxLife = 1.9 + Math.random() * 2.2;
            p.x = wf.x + (Math.random() - 0.5) * wf.width * 1.15;
            p.y = wf.bottomY + Math.random() * 2.2;
            p.z = wf.z + 5.2 + (Math.random() - 0.5) * 3.8;
            p.vx = (Math.random() - 0.5) * 3.0 + windX * 0.4;
            p.vy = 2.6 + Math.random() * 4.4;
            p.vz = 1.8 + Math.random() * 3.6 + windZ * 0.4;
          } else {
            p.x += (p.vx + windX * 0.25) * dt;
            p.y += p.vy * dt;
            p.z += (p.vz + windZ * 0.25) * dt;
            p.vy *= Math.exp(-0.45 * dt);
          }
          const idx = i * 3;
          this.sprayPositions[idx] = p.x;
          this.sprayPositions[idx + 1] = p.y;
          this.sprayPositions[idx + 2] = p.z;
        }
        (this.sprayPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    }
  }

  public dispose(): void {
    this.waterMesh.geometry.dispose();
    this.waterMat.dispose();
    this.upperStreamMesh.geometry.dispose();
    (this.upperStreamMesh.material as THREE.Material).dispose();
    this.reflector?.geometry.dispose();
    this.reflector?.dispose();
    this.sprayPoints.geometry.dispose();
    (this.sprayPoints.material as THREE.Material).dispose();
    this.waterfallCurtains.forEach((m) => m.dispose());
    this.plungeRings.forEach((r) => {
      r.geometry.dispose();
      (r.material as THREE.Material).dispose();
    });
  }
}
