import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';
import type { OutfitPreset, PlayerMotionState } from './types';

interface OutfitColors {
  jacket: string;
  trim: string;
  pants: string;
  scarf: string;
  gliderPrimary: string;
  gliderAccent: string;
}

const OUTFITS: Record<OutfitPreset, OutfitColors> = {
  terracotta: {
    jacket: '#c85a32',
    trim: '#1f252d',
    pants: '#32383e',
    scarf: '#e6c57a',
    gliderPrimary: '#e56f3e',
    gliderAccent: '#f5eedc',
  },
  fjord: {
    jacket: '#2a7c87',
    trim: '#1b2833',
    pants: '#2b3137',
    scarf: '#e9d8b4',
    gliderPrimary: '#2f9ca8',
    gliderAccent: '#f4f0e6',
  },
  obsidian: {
    jacket: '#2d323a',
    trim: '#c9943d',
    pants: '#1c2026',
    scarf: '#c84b31',
    gliderPrimary: '#2e3640',
    gliderAccent: '#e2aa4f',
  },
};

export class ExplorerCharacter {
  public readonly root = new THREE.Group();
  public readonly model = new THREE.Group();
  public readonly contactShadow: THREE.Mesh;

  private pelvisGroup = new THREE.Group();
  private torsoGroup = new THREE.Group();
  private headGroup = new THREE.Group();

  // Two-bone articulated arms & legs for realistic walking, running, swimming & gliding
  private leftArm = new THREE.Group();
  private leftForearm = new THREE.Group();
  private rightArm = new THREE.Group();
  private rightForearm = new THREE.Group();
  private leftLeg = new THREE.Group();
  private leftShin = new THREE.Group();
  private rightLeg = new THREE.Group();
  private rightShin = new THREE.Group();

  private scarfSegments: THREE.Mesh[] = [];
  private lanternLight: THREE.PointLight;
  private lanternGlassMat: THREE.MeshStandardMaterial;
  private gliderGroup = new THREE.Group();

  private jacketMat: THREE.MeshStandardMaterial;
  private trimMat: THREE.MeshStandardMaterial;
  private pantsMat: THREE.MeshStandardMaterial;
  private scarfMat: THREE.MeshStandardMaterial;
  private gliderMainMat: THREE.MeshStandardMaterial;
  private gliderStripeMat: THREE.MeshStandardMaterial;

  private animPhase = 0;
  private squashY = 1;
  private squashVel = 0;
  private gliderScale = 0;

  constructor(textures: ProceduralTextureSet) {
    this.root.name = 'explorer-character';
    this.root.add(this.model);

    const o = OUTFITS.terracotta;
    this.jacketMat = new THREE.MeshStandardMaterial({
      color: o.jacket,
      roughness: 0.72,
      metalness: 0.04,
      side: THREE.FrontSide,
    });
    this.trimMat = new THREE.MeshStandardMaterial({
      color: o.trim,
      roughness: 0.48,
      metalness: 0.14,
      side: THREE.FrontSide,
    });
    this.pantsMat = new THREE.MeshStandardMaterial({
      color: o.pants,
      roughness: 0.86,
      metalness: 0.02,
      side: THREE.FrontSide,
    });
    this.scarfMat = new THREE.MeshStandardMaterial({
      color: o.scarf,
      roughness: 0.82,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.gliderMainMat = new THREE.MeshStandardMaterial({
      color: o.gliderPrimary,
      roughness: 0.52,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    this.gliderStripeMat = new THREE.MeshStandardMaterial({
      color: o.gliderAccent,
      roughness: 0.56,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    const bootMat = new THREE.MeshStandardMaterial({ color: '#2b1e15', roughness: 0.44, metalness: 0.08 });
    const soleMat = new THREE.MeshStandardMaterial({ color: '#14171a', roughness: 0.92, metalness: 0.02 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#d9ac89', roughness: 0.62, metalness: 0.0 });
    const hairMat = new THREE.MeshStandardMaterial({ color: '#2d2219', roughness: 0.88, metalness: 0.0 });
    const packMat = new THREE.MeshStandardMaterial({ color: '#58533f', roughness: 0.88, metalness: 0.02 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: '#5a3922', roughness: 0.55, metalness: 0.05 });
    const matRollMat = new THREE.MeshStandardMaterial({ color: '#d7c39a', roughness: 0.94, metalness: 0.0 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: '#c4ae7d', roughness: 0.9, metalness: 0.0 });
    const steelMat = new THREE.MeshStandardMaterial({ color: '#b4bcc4', roughness: 0.28, metalness: 0.88 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#cda148', roughness: 0.22, metalness: 0.92 });
    const gogglesMat = new THREE.MeshPhysicalMaterial({
      color: '#1b384e',
      roughness: 0.05,
      metalness: 0.68,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 1.0,
    });
    this.lanternGlassMat = new THREE.MeshStandardMaterial({
      color: '#ffe2a6',
      emissive: '#ffaa40',
      emissiveIntensity: 0.5,
      roughness: 0.12,
      metalness: 0.08,
    });

    // --- PELVIS / HIPS (y = 0.92m, natural athletic proportions, total height ~1.84m) ---
    this.pelvisGroup.position.set(0, 0.92, 0);
    this.model.add(this.pelvisGroup);

    const pelvis = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.165, 0.18, 14),
      this.pantsMat,
    );
    pelvis.scale.set(1.25, 1, 0.82);
    pelvis.position.set(0, 0.0, 0);
    pelvis.castShadow = true;
    this.pelvisGroup.add(pelvis);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.068, 14), leatherMat);
    belt.scale.set(1.26, 1, 0.84);
    belt.position.set(0, 0.075, 0);
    this.pelvisGroup.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.066, 0.038), brassMat);
    buckle.position.set(0, 0.075, 0.162);
    this.pelvisGroup.add(buckle);

    const hipPouch = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.13, 0.12), leatherMat);
    hipPouch.position.set(-0.25, 0.04, 0.04);
    this.pelvisGroup.add(hipPouch);
    const canteen = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.145, 10), steelMat);
    canteen.position.set(0.25, 0.04, -0.02);
    this.pelvisGroup.add(canteen);

    // --- TORSO: athletic tapered chest/ribcage pivoting naturally from waist ---
    this.torsoGroup.position.set(0, 0.09, 0);
    this.pelvisGroup.add(this.torsoGroup);

    const abdomen = new THREE.Mesh(
      new THREE.CylinderGeometry(0.195, 0.175, 0.24, 14),
      this.jacketMat,
    );
    abdomen.scale.set(1.24, 1, 0.82);
    abdomen.position.set(0, 0.12, 0);
    abdomen.castShadow = true;
    abdomen.receiveShadow = true;
    this.torsoGroup.add(abdomen);

    const chest = new THREE.Mesh(
      new THREE.CylinderGeometry(0.23, 0.195, 0.30, 14),
      this.jacketMat,
    );
    chest.scale.set(1.24, 1, 0.82);
    chest.position.set(0, 0.36, 0);
    chest.castShadow = true;
    chest.receiveShadow = true;
    this.torsoGroup.add(chest);

    // Rounded storm shoulder yoke
    const yoke = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.235, 0.11, 14),
      this.trimMat,
    );
    yoke.scale.set(1.24, 1, 0.80);
    yoke.position.set(0, 0.53, 0);
    yoke.castShadow = true;
    this.torsoGroup.add(yoke);

    // Front vertical zipper storm placket + chest pocket + sternum harness
    const placket = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.50, 0.026), this.trimMat);
    placket.position.set(0, 0.26, 0.168);
    this.torsoGroup.add(placket);

    const zipPull = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.04, 0.02), brassMat);
    zipPull.position.set(0, 0.45, 0.184);
    this.torsoGroup.add(zipPull);

    const chestPocket = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.025), this.trimMat);
    chestPocket.position.set(0.12, 0.37, 0.162);
    this.torsoGroup.add(chestPocket);

    for (const side of [-1, 1]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.48, 0.03), leatherMat);
      strap.position.set(side * 0.13, 0.29, 0.162);
      this.torsoGroup.add(strap);
      const dRing = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.006, 6, 10), brassMat);
      dRing.position.set(side * 0.13, 0.40, 0.178);
      this.torsoGroup.add(dRing);
    }

    const sternumStrap = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.032, 0.032), this.trimMat);
    sternumStrap.position.set(0, 0.34, 0.172);
    this.torsoGroup.add(sternumStrap);

    // Articulated neck connecting shoulders to head cleanly
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.078, 0.13, 10), skinMat);
    neck.position.set(0, 0.61, 0.0);
    this.torsoGroup.add(neck);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.028, 8, 16), this.trimMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.585, 0);
    this.torsoGroup.add(collar);

    // --- TACTICAL EXPEDITION BACKPACK ---
    const frameL = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.62, 6), steelMat);
    frameL.position.set(-0.16, 0.30, -0.17);
    const frameR = frameL.clone();
    frameR.position.x = 0.16;
    this.torsoGroup.add(frameL, frameR);

    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.40, 0.20), packMat);
    pack.position.set(0, 0.30, -0.27);
    pack.castShadow = true;
    this.torsoGroup.add(pack);

    const lowerPack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.19), leatherMat);
    lowerPack.position.set(0, 0.06, -0.27);
    this.torsoGroup.add(lowerPack);

    const packFlap = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.23), this.trimMat);
    packFlap.position.set(0, 0.50, -0.27);
    packFlap.castShadow = true;
    this.torsoGroup.add(packFlap);

    for (const side of [-1, 1]) {
      const sidePouch = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.13), packMat);
      sidePouch.position.set(side * 0.22, 0.25, -0.27);
      this.torsoGroup.add(sidePouch);

      const rollStrap = new THREE.Mesh(new THREE.TorusGeometry(0.086, 0.011, 6, 14), leatherMat);
      rollStrap.rotation.y = Math.PI / 2;
      rollStrap.position.set(side * 0.11, 0.60, -0.27);
      this.torsoGroup.add(rollStrap);
    }

    const sleepingRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.40, 14), matRollMat);
    sleepingRoll.rotation.z = Math.PI / 2;
    sleepingRoll.position.set(0, 0.60, -0.27);
    sleepingRoll.castShadow = true;
    this.torsoGroup.add(sleepingRoll);

    const ropeCoil = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.022, 8, 16), ropeMat);
    ropeCoil.position.set(0, 0.34, -0.39);
    ropeCoil.castShadow = true;
    this.torsoGroup.add(ropeCoil);

    // Brass expedition lantern
    const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.052, 8), brassMat);
    lanternCap.position.set(0.22, 0.24, -0.35);
    this.torsoGroup.add(lanternCap);
    const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.058, 0.024, 8), brassMat);
    lanternBase.position.set(0.22, 0.115, -0.35);
    this.torsoGroup.add(lanternBase);
    const lanternBulb = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.038, 0.095, 10), this.lanternGlassMat);
    lanternBulb.position.set(0.22, 0.175, -0.35);
    this.torsoGroup.add(lanternBulb);
    const lanternHandle = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.008, 6, 12, Math.PI), brassMat);
    lanternHandle.position.set(0.22, 0.26, -0.35);
    this.torsoGroup.add(lanternHandle);
    this.lanternLight = new THREE.PointLight('#ffbe6b', 0.5, 16, 1.8);
    this.lanternLight.position.set(0.22, 0.175, -0.38);
    this.torsoGroup.add(this.lanternLight);

    // Trekking pole
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.009, 0.98, 7), steelMat);
    pole.position.set(-0.22, 0.34, -0.34);
    pole.rotation.z = 0.28;
    this.torsoGroup.add(pole);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.15, 7), leatherMat);
    grip.position.set(-0.34, 0.74, -0.34);
    grip.rotation.z = 0.28;
    this.torsoGroup.add(grip);

    // --- HEAD (heroic proportional sizing) ---
    this.headGroup.position.set(0, 0.68, 0.01);
    this.torsoGroup.add(this.headGroup);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.148, 18, 16), skinMat);
    head.scale.set(0.95, 1.06, 0.98);
    head.position.set(0, 0.125, 0);
    head.castShadow = true;
    this.headGroup.add(head);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.048, 6), skinMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 0.11, 0.146);
    this.headGroup.add(nose);

    const hairBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.152, 12, 10, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.35),
      hairMat,
    );
    hairBack.position.set(0, 0.105, -0.02);
    this.headGroup.add(hairBack);

    const beanie = new THREE.Mesh(
      new THREE.SphereGeometry(0.162, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      this.trimMat,
    );
    beanie.position.set(0, 0.155, -0.01);
    beanie.castShadow = true;
    this.headGroup.add(beanie);

    const beanieCuff = new THREE.Mesh(new THREE.TorusGeometry(0.154, 0.028, 8, 20), this.jacketMat);
    beanieCuff.rotation.x = Math.PI / 2;
    beanieCuff.position.set(0, 0.19, -0.005);
    this.headGroup.add(beanieCuff);

    const goggleStrap = new THREE.Mesh(new THREE.TorusGeometry(0.158, 0.019, 6, 20), bootMat);
    goggleStrap.rotation.x = Math.PI / 2;
    goggleStrap.position.set(0, 0.158, 0);
    this.headGroup.add(goggleStrap);

    const goggleFrame = new THREE.Mesh(new THREE.BoxGeometry(0.245, 0.078, 0.06), bootMat);
    goggleFrame.position.set(0, 0.152, 0.116);
    this.headGroup.add(goggleFrame);
    for (const side of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.102, 0.056, 0.024), gogglesMat);
      lens.position.set(side * 0.059, 0.152, 0.146);
      this.headGroup.add(lens);
    }

    // Flowing tapered scarf (6 segments)
    for (let i = 0; i < 6; i++) {
      const w = 0.15 - i * 0.013;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(w, 0.026, 0.17), this.scarfMat);
      seg.position.set(0, 0.56 - i * 0.04, -0.18 - i * 0.145);
      seg.castShadow = true;
      this.torsoGroup.add(seg);
      this.scarfSegments.push(seg);
    }

    // --- 2-BONE ARTICULATED ARMS (Shoulder -> Upper -> Elbow Pivot -> Forearm -> Glove) ---
    const buildArm = (side: -1 | 1, shoulderPivot: THREE.Group, elbowPivot: THREE.Group) => {
      shoulderPivot.position.set(side * 0.31, 0.49, 0);
      const shoulderBall = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 10), this.trimMat);
      shoulderBall.castShadow = true;
      shoulderPivot.add(shoulderBall);

      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.064, 0.18, 6, 10), this.jacketMat);
      upper.position.set(0, -0.15, 0);
      upper.castShadow = true;
      shoulderPivot.add(upper);

      elbowPivot.position.set(0, -0.29, 0);
      const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), this.trimMat);
      elbowPivot.add(elbowBall);

      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.053, 0.18, 6, 10), this.jacketMat);
      forearm.position.set(0, -0.14, 0);
      forearm.castShadow = true;
      elbowPivot.add(forearm);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.054, 0.05, 10), this.trimMat);
      cuff.position.set(0, -0.26, 0);
      elbowPivot.add(cuff);

      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), bootMat);
      glove.scale.set(0.85, 1.12, 0.95);
      glove.position.set(0, -0.32, 0.01);
      glove.castShadow = true;
      elbowPivot.add(glove);

      shoulderPivot.add(elbowPivot);
      this.torsoGroup.add(shoulderPivot);
    };
    buildArm(-1, this.leftArm, this.leftForearm);
    buildArm(1, this.rightArm, this.rightForearm);

    // --- 2-BONE ARTICULATED LEGS (Hip -> Thigh -> Knee Pivot -> Shin -> Laced Boot) ---
    const buildLeg = (side: -1 | 1, hipPivot: THREE.Group, kneePivot: THREE.Group) => {
      hipPivot.position.set(side * 0.135, -0.02, 0);
      const hipBall = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), this.pantsMat);
      hipPivot.add(hipBall);

      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.28, 6, 10), this.pantsMat);
      thigh.position.set(0, -0.22, 0);
      thigh.castShadow = true;
      hipPivot.add(thigh);

      kneePivot.position.set(0, -0.43, 0);
      const kneeBall = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), this.trimMat);
      kneeBall.position.set(0, 0, 0.012);
      kneePivot.add(kneeBall);

      const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.28, 6, 10), this.pantsMat);
      shin.position.set(0, -0.20, 0);
      shin.castShadow = true;
      kneePivot.add(shin);

      const bootCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.08, 0.08, 10), leatherMat);
      bootCollar.position.set(0, -0.35, 0);
      kneePivot.add(bootCollar);
      const bootBody = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.125, 0.265), bootMat);
      bootBody.position.set(0, -0.415, 0.048);
      bootBody.castShadow = true;
      kneePivot.add(bootBody);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.158, 0.04, 0.285), soleMat);
      sole.position.set(0, -0.47, 0.048);
      kneePivot.add(sole);
      const laces = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.028, 0.11), ropeMat);
      laces.position.set(0, -0.355, 0.09);
      kneePivot.add(laces);

      hipPivot.add(kneePivot);
      this.pelvisGroup.add(hipPivot);
    };
    buildLeg(-1, this.leftLeg, this.leftShin);
    buildLeg(1, this.rightLeg, this.rightShin);

    // Upgraded multi-ribbed Paraglider Wing
    this.buildParaglider();
    this.gliderGroup.position.set(0, 3.25, -0.1);
    this.gliderGroup.scale.setScalar(0.001);
    this.gliderGroup.visible = false;
    this.model.add(this.gliderGroup);

    // Soft radial contact shadow grounded underneath boots
    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 1.75),
      new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      }),
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.04;
    this.contactShadow.renderOrder = 1;
    this.root.add(this.contactShadow);
  }

  public setOutfit(preset: OutfitPreset): void {
    const o = OUTFITS[preset];
    this.jacketMat.color.set(o.jacket);
    this.trimMat.color.set(o.trim);
    this.pantsMat.color.set(o.pants);
    this.scarfMat.color.set(o.scarf);
    this.gliderMainMat.color.set(o.gliderPrimary);
    this.gliderStripeMat.color.set(o.gliderAccent);
  }

  private buildParaglider(): void {
    const segments = 11;
    const span = 6.2;
    const chord = 2.05;
    for (let i = 0; i < segments; i++) {
      const t = (i / (segments - 1)) * 2 - 1;
      const x = t * (span * 0.5);
      const archY = Math.cos(t * Math.PI * 0.45) * 0.72 - 0.36;
      const cellWidth = (span / segments) * 1.07;
      const cellChord = chord * (1 - Math.abs(t) * 0.35);
      const mat = i % 3 === 1 ? this.gliderStripeMat : this.gliderMainMat;
      const cell = new THREE.Mesh(new THREE.BoxGeometry(cellWidth, 0.16, cellChord), mat);
      cell.position.set(x, archY, -Math.abs(t) * 0.32);
      cell.rotation.z = -t * 0.34;
      cell.castShadow = true;
      this.gliderGroup.add(cell);
      if (i === 0 || i === segments - 1) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.45, cellChord * 0.7), this.gliderStripeMat);
        fin.position.set(x + (i === 0 ? -0.26 : 0.26), archY - 0.18, -0.35);
        this.gliderGroup.add(fin);
      }
    }

    const lineMat = new THREE.LineBasicMaterial({ color: '#e6dfd0', transparent: true, opacity: 0.72 });
    const anchors = [-2.5, -1.6, -0.8, 0, 0.8, 1.6, 2.5];
    for (const ax of anchors) {
      const t = ax / (span * 0.5);
      const ay = Math.cos(t * Math.PI * 0.45) * 0.72 - 0.36;
      const side = ax < 0 ? -0.24 : ax > 0 ? 0.24 : 0;
      const front = [new THREE.Vector3(side, -1.85, 0.04), new THREE.Vector3(ax, ay, 0.42)];
      const back = [new THREE.Vector3(side, -1.85, -0.08), new THREE.Vector3(ax, ay, -0.46)];
      this.gliderGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(front), lineMat));
      this.gliderGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(back), lineMat));
    }
  }

  public triggerLandingImpact(strength: number): void {
    this.squashVel -= Math.min(4.2, strength * 0.45);
  }

  public update(
    dt: number,
    time: number,
    state: PlayerMotionState,
    speed: number,
    windX: number,
    windZ: number,
    dayLightFactor: number,
    gliding: boolean,
    bankAngle: number,
    groundGap: number,
    visible: boolean,
  ): void {
    this.model.visible = visible;

    const nightFactor = 1 - Math.min(1, dayLightFactor * 1.4);
    this.lanternLight.intensity = 0.25 + nightFactor * 5.8;
    this.lanternGlassMat.emissiveIntensity = 0.45 + nightFactor * 3.4;

    // Squash & stretch recovery spring
    const springF = (1 - this.squashY) * 140 - this.squashVel * 14;
    this.squashVel += springF * dt;
    this.squashY = THREE.MathUtils.clamp(this.squashY + this.squashVel * dt, 0.72, 1.24);
    const invXZ = 1 / Math.sqrt(this.squashY);
    this.model.scale.set(invXZ, this.squashY, invXZ);

    // Paraglider deployment
    const targetG = gliding ? 1 : 0;
    this.gliderScale = THREE.MathUtils.damp(this.gliderScale, targetG, 8, dt);
    if (this.gliderScale > 0.02) {
      this.gliderGroup.visible = true;
      this.gliderGroup.scale.setScalar(this.gliderScale);
      this.gliderGroup.rotation.z = THREE.MathUtils.damp(
        this.gliderGroup.rotation.z,
        bankAngle * 0.55,
        6,
        dt,
      );
    } else {
      this.gliderGroup.visible = false;
    }

    // Contact shadow scale & opacity vs height
    const shadowFade = Math.max(0, 1 - groundGap / 10);
    this.contactShadow.position.y = -groundGap + 0.05;
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = shadowFade * 0.56;
    const sc = 1 + Math.min(1.8, groundGap * 0.14);
    this.contactShadow.scale.set(sc, sc, 1);

    // Natural 2-bone procedural gait cycles
    const rate =
      state === 'sprint' ? 13.8 : state === 'walk' ? 8.2 : state === 'swim' ? 5.2 : 2.0;
    this.animPhase += dt * rate;
    const k = 1 - Math.exp(-12 * dt);

    let lLegX = 0, rLegX = 0, lKnee = 0.06, rKnee = 0.06;
    let lArmX = 0, rArmX = 0, lElbow = -0.14, rElbow = -0.14;
    let torsoPitch = 0, torsoRoll = 0, torsoYaw = 0, bobY = 0;

    if (state === 'idle') {
      bobY = Math.sin(time * 2.1) * 0.02;
      lArmX = Math.sin(time * 1.4) * 0.035;
      rArmX = -lArmX;
      lElbow = -0.18;
      rElbow = -0.18;
      lKnee = 0.05;
      rKnee = 0.05;
    } else if (state === 'walk') {
      const m = Math.min(1, speed / 5.5);
      const s = Math.sin(this.animPhase);
      const c = Math.cos(this.animPhase);
      lLegX = -s * 0.52 * m;
      rLegX = s * 0.52 * m;
      lKnee = Math.max(0.06, c * 0.65 * m);
      rKnee = Math.max(0.06, -c * 0.65 * m);
      lArmX = s * 0.42 * m;
      rArmX = -s * 0.42 * m;
      lElbow = -0.25 - Math.max(0, -s) * 0.35 * m;
      rElbow = -0.25 - Math.max(0, s) * 0.35 * m;
      torsoPitch = 0.08 * m;
      torsoYaw = -s * 0.10 * m;
      torsoRoll = s * 0.03 * m;
      bobY = Math.abs(c) * 0.055 * m;
    } else if (state === 'sprint') {
      const m = Math.min(1, speed / 9.5);
      const s = Math.sin(this.animPhase);
      const c = Math.cos(this.animPhase);
      lLegX = -s * 0.88 * m;
      rLegX = s * 0.88 * m;
      lKnee = Math.max(0.14, (c * 0.95 + 0.35) * m);
      rKnee = Math.max(0.14, (-c * 0.95 + 0.35) * m);
      lArmX = s * 0.82 * m;
      rArmX = -s * 0.82 * m;
      lElbow = -1.15;
      rElbow = -1.15;
      torsoPitch = 0.28 * m;
      torsoYaw = -s * 0.18 * m;
      torsoRoll = s * 0.055 * m;
      bobY = Math.abs(c) * 0.12 * m - 0.04;
    } else if (state === 'jump' || state === 'fall') {
      lLegX = -0.35;
      rLegX = 0.22;
      lKnee = 0.68;
      rKnee = 0.42;
      lArmX = -0.95;
      rArmX = -0.78;
      lElbow = -0.6;
      rElbow = -0.5;
      torsoPitch = 0.12;
    } else if (state === 'swim') {
      // Rhythmic freestyle swimming stroke & flutter kick
      const s = Math.sin(this.animPhase);
      const c = Math.cos(this.animPhase);
      torsoPitch = 1.24;
      torsoRoll = s * 0.26;
      bobY = -0.26 + Math.sin(time * 2.8) * 0.07;
      lArmX = -1.55 + s * 1.15;
      rArmX = -1.55 - s * 1.15;
      lElbow = -0.35 - Math.max(0, c) * 0.7;
      rElbow = -0.35 - Math.max(0, -c) * 0.7;
      lLegX = Math.sin(this.animPhase * 2.2) * 0.38;
      rLegX = -lLegX;
      lKnee = 0.18 + Math.max(0, Math.cos(this.animPhase * 2.2)) * 0.35;
      rKnee = 0.18 + Math.max(0, -Math.cos(this.animPhase * 2.2)) * 0.35;
    } else if (state === 'glide') {
      torsoPitch = 0.48;
      torsoRoll = bankAngle * 0.48;
      lLegX = 0.32;
      rLegX = 0.46;
      lKnee = 0.42;
      rKnee = 0.56;
      lArmX = -2.28;
      rArmX = -2.28;
      lElbow = -0.35;
      rElbow = -0.35;
    }

    this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, lLegX, k);
    this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, rLegX, k);
    this.leftShin.rotation.x = THREE.MathUtils.lerp(this.leftShin.rotation.x, lKnee, k);
    this.rightShin.rotation.x = THREE.MathUtils.lerp(this.rightShin.rotation.x, rKnee, k);
    this.leftArm.rotation.x = THREE.MathUtils.lerp(this.leftArm.rotation.x, lArmX, k);
    this.rightArm.rotation.x = THREE.MathUtils.lerp(this.rightArm.rotation.x, rArmX, k);
    this.leftForearm.rotation.x = THREE.MathUtils.lerp(this.leftForearm.rotation.x, lElbow, k);
    this.rightForearm.rotation.x = THREE.MathUtils.lerp(this.rightForearm.rotation.x, rElbow, k);

    this.pelvisGroup.position.y = THREE.MathUtils.lerp(this.pelvisGroup.position.y, 0.92 + bobY, k);
    this.torsoGroup.rotation.x = THREE.MathUtils.lerp(this.torsoGroup.rotation.x, torsoPitch, k);
    this.torsoGroup.rotation.y = THREE.MathUtils.lerp(this.torsoGroup.rotation.y, torsoYaw, k);
    this.torsoGroup.rotation.z = THREE.MathUtils.lerp(this.torsoGroup.rotation.z, torsoRoll, k);

    // Subtle counter-bob on head so gaze stays steady during sprint
    this.headGroup.rotation.x = THREE.MathUtils.lerp(this.headGroup.rotation.x, -torsoPitch * 0.55, k);

    // Flowing wind-reactive scarf segments
    const flutterSpeed = 4.6 + speed * 0.95 + Math.hypot(windX, windZ) * 0.6;
    for (let i = 0; i < this.scarfSegments.length; i++) {
      const seg = this.scarfSegments[i];
      const wave = Math.sin(time * flutterSpeed - i * 1.1) * (0.04 + i * 0.028);
      const lift = Math.min(0.45, speed * 0.045);
      seg.position.y = 0.56 - i * (0.052 - lift * 0.055) + wave * 0.42;
      seg.position.x = Math.sin(time * flutterSpeed * 0.72 - i * 0.85) * (0.03 + i * 0.032) + windX * 0.012 * i;
      seg.position.z = -0.18 - i * (0.145 + Math.min(0.08, speed * 0.008));
      seg.rotation.x = -0.22 + lift + wave;
      seg.rotation.y = wave * 0.65;
    }
  }

  public dispose(): void {
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }
}
