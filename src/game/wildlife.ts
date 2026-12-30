import * as THREE from 'three';
import { mulberry32 } from './noise';
import type { EarthWorld } from './world';

interface AnimalAgent {
  group: THREE.Group;
  legs: THREE.Group[];
  headPivot: THREE.Group;
  x: number;
  z: number;
  yaw: number;
  targetYaw: number;
  speed: number;
  state: 'graze' | 'walk' | 'flee';
  timer: number;
  phase: number;
  homeX: number;
  homeZ: number;
}

interface BirdAgent {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  flapPhase: number;
  flapSpeed: number;
  orbitRadius: number;
  orbitAngle: number;
  baseY: number;
  centerX: number;
  centerZ: number;
}

export class WildlifeSystem {
  public readonly group = new THREE.Group();
  private animals: AnimalAgent[] = [];
  private birds: BirdAgent[] = [];
  private rng = mulberry32(8421);

  constructor() {
    this.group.name = 'wildlife-system';
  }

  private buildAnimal(archetype: 'deer' | 'elk' | 'camel' | 'ibex'): {
    group: THREE.Group;
    legs: THREE.Group[];
    headPivot: THREE.Group;
  } {
    const g = new THREE.Group();
    const isCamel = archetype === 'camel';
    const isElk = archetype === 'elk';
    const isIbex = archetype === 'ibex';

    const coatColor = isCamel
      ? '#b88f5a'
      : isElk
        ? '#6c5138'
        : isIbex
          ? '#7f7363'
          : '#8a6240';
    const bellyColor = isCamel ? '#cbb085' : '#dfd2bf';
    const hoofColor = '#28221e';
    const antlerColor = '#d8cfb8';

    const coatMat = new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.88, metalness: 0.0 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: bellyColor, roughness: 0.92, metalness: 0.0 });
    const hoofMat = new THREE.MeshStandardMaterial({ color: hoofColor, roughness: 0.55, metalness: 0.08 });
    const antlerMat = new THREE.MeshStandardMaterial({ color: antlerColor, roughness: 0.72, metalness: 0.05 });

    const scale = isElk ? 1.24 : isCamel ? 1.32 : isIbex ? 0.92 : 1.0;

    // Primary body
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.52, 1.32), coatMat);
    body.position.set(0, 1.02, 0);
    body.castShadow = true;
    g.add(body);

    const belly = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 1.08), bellyMat);
    belly.position.set(0, 0.78, 0);
    g.add(belly);

    if (isCamel) {
      const hump = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), coatMat);
      hump.scale.set(0.85, 1.05, 1.15);
      hump.position.set(0, 1.38, -0.05);
      hump.castShadow = true;
      g.add(hump);
    }

    // Neck & head pivot
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.18, 0.58);
    g.add(headPivot);

    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.16, isCamel ? 0.78 : 0.52, 8),
      coatMat,
    );
    neck.position.set(0, isCamel ? 0.34 : 0.22, 0.16);
    neck.rotation.x = 0.42;
    neck.castShadow = true;
    headPivot.add(neck);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.42), coatMat);
    head.position.set(0, isCamel ? 0.68 : 0.46, 0.36);
    head.castShadow = true;
    headPivot.add(head);

    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.16), hoofMat);
    snout.position.set(0, isCamel ? 0.65 : 0.43, 0.60);
    headPivot.add(snout);

    // Ears
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 5), coatMat);
      ear.position.set(side * 0.12, isCamel ? 0.8 : 0.6, 0.26);
      ear.rotation.z = -side * 0.55;
      headPivot.add(ear);
    }

    // Antlers / curved horns for deer, elk, ibex
    if (!isCamel) {
      for (const side of [-1, 1]) {
        const horn = new THREE.Mesh(
          new THREE.CylinderGeometry(0.015, 0.032, isElk ? 0.68 : 0.46, 6),
          antlerMat,
        );
        horn.position.set(side * 0.16, 0.74, 0.26);
        horn.rotation.z = -side * (isIbex ? 0.28 : 0.55);
        horn.rotation.x = isIbex ? -0.58 : -0.22;
        headPivot.add(horn);
        if (isElk || archetype === 'deer') {
          const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.02, 0.28, 5), antlerMat);
          tine.position.set(side * 0.26, 0.82, 0.34);
          tine.rotation.x = 0.5;
          headPivot.add(tine);
        }
      }
    }

    // Tail
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.24, 0.10), bellyMat);
    tail.position.set(0, 1.02, -0.70);
    tail.rotation.x = 0.35;
    g.add(tail);

    // 4 articulated legs
    const legs: THREE.Group[] = [];
    const legOffsets: [number, number][] = [
      [-0.19, 0.44],
      [0.19, 0.44],
      [-0.19, -0.44],
      [0.19, -0.44],
    ];
    for (const [lx, lz] of legOffsets) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, 0.80, lz);
      const legMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.048, 0.72, 7), coatMat);
      legMesh.position.set(0, -0.36, 0);
      legMesh.castShadow = true;
      pivot.add(legMesh);
      const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.10, 6), hoofMat);
      hoof.position.set(0, -0.75, 0);
      pivot.add(hoof);
      g.add(pivot);
      legs.push(pivot);
    }

    g.scale.setScalar(scale);
    return { group: g, legs, headPivot };
  }

  private buildBird(colorHex: string): BirdAgent {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.72 });
    const wingMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.68,
      side: THREE.DoubleSide,
    });
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.56, 6), bodyMat);
    body.rotation.x = Math.PI / 2;
    g.add(body);

    const wingGeoL = new THREE.BoxGeometry(0.88, 0.03, 0.24);
    wingGeoL.translate(-0.44, 0, 0);
    const wingGeoR = new THREE.BoxGeometry(0.88, 0.03, 0.24);
    wingGeoR.translate(0.44, 0, 0);

    const leftWing = new THREE.Mesh(wingGeoL, wingMat);
    const rightWing = new THREE.Mesh(wingGeoR, wingMat);
    g.add(leftWing, rightWing);

    return {
      group: g,
      leftWing,
      rightWing,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      flapPhase: this.rng() * Math.PI * 2,
      flapSpeed: 5.2 + this.rng() * 3.5,
      orbitRadius: 22 + this.rng() * 36,
      orbitAngle: this.rng() * Math.PI * 2,
      baseY: 20 + this.rng() * 26,
      centerX: (this.rng() - 0.5) * 40,
      centerZ: -15 + (this.rng() - 0.5) * 60,
    };
  }

  public syncRegion(world: EarthWorld): void {
    // Clear previous entities cleanly
    while (this.group.children.length > 0) {
      const ch = this.group.children[0];
      ch.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      this.group.remove(ch);
    }
    this.animals = [];
    this.birds = [];
    this.rng = mulberry32(world.region.seed * 17 + 31);

    // Spawn 11 grounded herd animals around scenic valleys & banks
    const targetCount = 11;
    let attempts = 0;
    while (this.animals.length < targetCount && attempts < 140) {
      attempts++;
      const x = (this.rng() - 0.5) * 120;
      const z = -34 + this.rng() * 110;
      const h = world.groundHeightAt(x, z);
      const wl = world.waterLevelAt(x, z);
      const slope = world.slopeAt(x, z);
      if (h < wl + 1.2 || slope > 0.28 || Math.hypot(x - 16, z - 8) < 9) continue;

      const built = this.buildAnimal(world.region.wildlifeType);
      built.group.position.set(x, h, z);
      const yaw = this.rng() * Math.PI * 2;
      built.group.rotation.y = yaw;
      this.group.add(built.group);

      this.animals.push({
        group: built.group,
        legs: built.legs,
        headPivot: built.headPivot,
        x,
        z,
        yaw,
        targetYaw: yaw,
        speed: 0,
        state: this.rng() > 0.5 ? 'graze' : 'walk',
        timer: 2 + this.rng() * 5,
        phase: this.rng() * Math.PI * 2,
        homeX: x,
        homeZ: z,
      });
    }

    // Spawn 24 soaring birds riding valley thermals & waterfall updrafts
    const birdPalette =
      world.region.id === 'amazon'
        ? ['#e0523c', '#3ea65b', '#e5c149']
        : ['#f0ede6', '#d8d4cc', '#2e343a'];
    for (let i = 0; i < 24; i++) {
      const col = birdPalette[i % birdPalette.length];
      const b = this.buildBird(col);
      b.centerX = world.region.hasWaterfall ? (this.rng() - 0.5) * 34 : 10 + (this.rng() - 0.5) * 30;
      b.centerZ = world.region.hasWaterfall ? -35 + (this.rng() - 0.5) * 35 : 8 + (this.rng() - 0.5) * 30;
      b.baseY = (world.region.hasWaterfall ? world.waterfall.topY : 18) + (this.rng() - 0.25) * 20;
      this.group.add(b.group);
      this.birds.push(b);
    }
  }

  public update(
    dt: number,
    time: number,
    world: EarthWorld,
    playerX: number,
    playerZ: number,
    windX: number,
    windZ: number,
  ): void {
    // Update ground animals AI & gait
    for (const a of this.animals) {
      const distToPlayer = Math.hypot(a.x - playerX, a.z - playerZ);

      // Keep animals active near the player in an endless world by wrapping home gently
      if (distToPlayer > 140) {
        const ang = Math.atan2(a.z - playerZ, a.x - playerX) + Math.PI;
        a.x = playerX + Math.cos(ang) * 95;
        a.z = playerZ + Math.sin(ang) * 95;
        a.homeX = a.x;
        a.homeZ = a.z;
      }

      a.timer -= dt;
      if (distToPlayer < 14) {
        a.state = 'flee';
        a.targetYaw = Math.atan2(a.x - playerX, a.z - playerZ);
        a.timer = 2.4;
      } else if (a.timer <= 0) {
        if (Math.random() < 0.45) {
          a.state = 'graze';
          a.timer = 3 + Math.random() * 5;
        } else {
          a.state = 'walk';
          const toHome = Math.hypot(a.x - a.homeX, a.z - a.homeZ);
          a.targetYaw =
            toHome > 28
              ? Math.atan2(a.homeX - a.x, a.homeZ - a.z)
              : a.yaw + (Math.random() - 0.5) * 1.8;
          a.timer = 3 + Math.random() * 4;
        }
      }

      const desiredSpeed = a.state === 'flee' ? 6.2 : a.state === 'walk' ? 1.55 : 0;
      a.speed = THREE.MathUtils.damp(a.speed, desiredSpeed, 4.5, dt);

      // Smooth steering
      let dYaw = a.targetYaw - a.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      a.yaw += dYaw * Math.min(1, dt * (a.state === 'flee' ? 5.2 : 2.1));

      const nx = a.x + Math.sin(a.yaw) * a.speed * dt;
      const nz = a.z + Math.cos(a.yaw) * a.speed * dt;
      const nextH = world.groundHeightAt(nx, nz);
      const wl = world.waterLevelAt(nx, nz);
      if (nextH > wl + 0.45 && world.slopeAt(nx, nz) < 0.42) {
        a.x = nx;
        a.z = nz;
      } else {
        a.targetYaw += Math.PI * 0.75;
      }

      const h = world.groundHeightAt(a.x, a.z);
      a.group.position.set(a.x, h, a.z);
      a.group.rotation.y = a.yaw;

      // Leg gait & grazing head nod
      a.phase += dt * (a.speed > 0.3 ? a.speed * 2.8 : 1.0);
      const legAmp = Math.min(0.68, a.speed * 0.14);
      a.legs[0].rotation.x = Math.sin(a.phase) * legAmp;
      a.legs[1].rotation.x = -Math.sin(a.phase) * legAmp;
      a.legs[2].rotation.x = -Math.sin(a.phase) * legAmp;
      a.legs[3].rotation.x = Math.sin(a.phase) * legAmp;

      const targetHeadX = a.state === 'graze' ? 0.65 + Math.sin(time * 2 + a.phase) * 0.12 : 0;
      a.headPivot.rotation.x = THREE.MathUtils.damp(a.headPivot.rotation.x, targetHeadX, 4, dt);
    }

    // Update soaring birds (flocking orbital thermal glides)
    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];
      b.orbitAngle += dt * (0.22 + (i % 4) * 0.045);
      const tx = b.centerX + Math.cos(b.orbitAngle) * b.orbitRadius + windX * 0.8;
      const tz = b.centerZ + Math.sin(b.orbitAngle) * b.orbitRadius * 0.78 + windZ * 0.8;
      const ty = b.baseY + Math.sin(time * 0.65 + i) * 3.8;

      const dx = tx - b.pos.x;
      const dy = ty - b.pos.y;
      const dz = tz - b.pos.z;
      b.pos.x += dx * Math.min(1, dt * 1.1);
      b.pos.y += dy * Math.min(1, dt * 1.1);
      b.pos.z += dz * Math.min(1, dt * 1.1);
      b.group.position.copy(b.pos);

      const moveYaw = Math.atan2(dx, dz);
      b.group.rotation.y = moveYaw;
      b.group.rotation.z = -0.22; // graceful bank into thermal turn

      // Alternate active flapping with serene soaring glide
      b.flapPhase += dt * b.flapSpeed;
      const glideCycle = Math.sin(time * 0.8 + i * 1.7);
      const flap = glideCycle > -0.2 ? Math.sin(b.flapPhase) * 0.55 : 0.1;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
    }
  }

  public dispose(): void {
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }
}
