import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { ColorGradePreset } from './types';

interface GradeParams {
  lift: [number, number, number];
  gamma: [number, number, number];
  gain: [number, number, number];
  saturation: number;
  contrast: number;
  vignette: number;
  exposure: number;
}

const GRADE_PRESETS: Record<ColorGradePreset, GradeParams> = {
  natural: {
    lift: [0.004, 0.008, 0.014],
    gamma: [1.0, 1.0, 1.0],
    gain: [1.02, 1.01, 0.99],
    saturation: 1.06,
    contrast: 1.04,
    vignette: 0.28,
    exposure: 1.08,
  },
  golden: {
    lift: [0.018, 0.008, -0.006],
    gamma: [1.04, 1.0, 0.94],
    gain: [1.14, 1.02, 0.88],
    saturation: 1.18,
    contrast: 1.08,
    vignette: 0.36,
    exposure: 1.12,
  },
  nordic: {
    lift: [-0.004, 0.008, 0.022],
    gamma: [0.96, 1.0, 1.05],
    gain: [0.94, 1.0, 1.08],
    saturation: 0.92,
    contrast: 1.12,
    vignette: 0.34,
    exposure: 1.06,
  },
  vivid: {
    lift: [0.006, 0.004, 0.01],
    gamma: [1.01, 1.02, 1.01],
    gain: [1.06, 1.05, 1.04],
    saturation: 1.32,
    contrast: 1.14,
    vignette: 0.24,
    exposure: 1.1,
  },
};

const ColorGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uLift: { value: new THREE.Vector3(0, 0, 0) },
    uGamma: { value: new THREE.Vector3(1, 1, 1) },
    uGain: { value: new THREE.Vector3(1, 1, 1) },
    uSaturation: { value: 1.06 },
    uContrast: { value: 1.04 },
    uVignette: { value: 0.28 },
    uGrain: { value: 0.022 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec3 uLift;
    uniform vec3 uGamma;
    uniform vec3 uGain;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uVignette;
    uniform float uGrain;
    varying vec2 vUv;

    float rand(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = max(texel.rgb, vec3(0.0));

      // Lift / Gamma / Gain filmic color balance
      col = col * uGain + uLift;
      col = pow(max(col, vec3(0.0)), 1.0 / max(uGamma, vec3(0.2)));

      // Contrast around mid-grey
      col = (col - 0.5) * uContrast + 0.5;

      // Saturation preserving luminance
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Soft cinematic lens vignette
      vec2 centered = vUv - 0.5;
      float vig = smoothstep(0.9, 0.25, length(centered) * (1.1 + uVignette * 0.45));
      col *= mix(1.0, vig, uVignette);

      // Subtle animated film grain
      float grain = (rand(vUv * 512.0 + fract(uTime * 11.3)) - 0.5) * uGrain;
      col += grain;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), texel.a);
    }
  `,
};

export class CinematicPostFX {
  public readonly composer: EffectComposer | null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private targetPreset: GradeParams = GRADE_PRESETS.natural;
  private currentLift = new THREE.Vector3(...GRADE_PRESETS.natural.lift);
  private currentGamma = new THREE.Vector3(...GRADE_PRESETS.natural.gamma);
  private currentGain = new THREE.Vector3(...GRADE_PRESETS.natural.gain);
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    isSoftwareGl: boolean,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.isSoftwareGl = isSoftwareGl;

    if (isSoftwareGl) {
      // Skip multi-pass composer on software WebGL for smooth responsiveness; ACES tone mapping stays active
      this.composer = null;
      return;
    }

    const w = window.innerWidth;
    const h = window.innerHeight;
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w / 2, h / 2),
      0.24, // restrained cinematic highlight shimmer
      0.55,
      0.86,
    );
    this.composer.addPass(this.bloomPass);

    this.gradePass = new ShaderPass(ColorGradeShader);
    this.composer.addPass(this.gradePass);

    this.composer.addPass(new OutputPass());
  }

  public setPreset(preset: ColorGradePreset): void {
    this.targetPreset = GRADE_PRESETS[preset];
  }

  public resize(width: number, height: number): void {
    if (!this.composer) return;
    this.composer.setSize(width, height);
    if (this.bloomPass) {
      this.bloomPass.resolution.set(width / 2, height / 2);
    }
  }

  public render(dt: number, time: number, weatherExposureScale = 1.0): void {
    const k = 1 - Math.exp(-3.5 * dt);
    const t = this.targetPreset;

    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(
      this.renderer.toneMappingExposure,
      t.exposure * weatherExposureScale,
      k,
    );

    if (this.composer && this.gradePass) {
      this.currentLift.lerp(new THREE.Vector3(...t.lift), k);
      this.currentGamma.lerp(new THREE.Vector3(...t.gamma), k);
      this.currentGain.lerp(new THREE.Vector3(...t.gain), k);

      const u = this.gradePass.uniforms;
      u.uTime.value = time;
      u.uLift.value.copy(this.currentLift);
      u.uGamma.value.copy(this.currentGamma);
      u.uGain.value.copy(this.currentGain);
      u.uSaturation.value = THREE.MathUtils.lerp(u.uSaturation.value, t.saturation, k);
      u.uContrast.value = THREE.MathUtils.lerp(u.uContrast.value, t.contrast, k);
      u.uVignette.value = THREE.MathUtils.lerp(u.uVignette.value, t.vignette, k);

      this.composer.render();
    } else if (this.isSoftwareGl || !this.composer) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public dispose(): void {
    this.bloomPass?.dispose();
    this.composer?.dispose();
  }
}
