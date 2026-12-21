import * as THREE from 'three';
import type { ProceduralTexturePack } from './textures';

export interface SolSkiffRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  thrusterMat: THREE.MeshStandardMaterial;
  repulsorMat: THREE.MeshBasicMaterial;
  contactShadow: THREE.Mesh;
  updateVisuals: (
    dt: number,
    timeSec: number,
    wingSpread: number,
    boostAmt: number,
    pitch: number,
    roll: number,
    surfaceY: number,
    craftY: number
  ) => void;
}

export function createSolSkiffRig(tex: ProceduralTexturePack): SolSkiffRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const hullMat = new THREE.MeshStandardMaterial({
    map: tex.hullColor,
    roughness: 0.28,
    metalness: 0.24,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd8a84e,
    roughness: 0.24,
    metalness: 0.9,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x263240,
    roughness: 0.42,
    metalness: 0.78,
  });
  const coralMat = new THREE.MeshStandardMaterial({
    color: 0xd54d35,
    roughness: 0.32,
    metalness: 0.18,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x16415c,
    roughness: 0.06,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 0.95,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    map: tex.solarCellColor,
    roughness: 0.22,
    metalness: 0.72,
  });
  const thrusterMat = new THREE.MeshStandardMaterial({
    color: 0x7ef7eb,
    emissive: 0x26d9cc,
    emissiveIntensity: 1.5,
    roughness: 0.15,
  });
  const repulsorMat = new THREE.MeshBasicMaterial({
    color: 0x4ef0e0,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // 1. Sleek tapered primary fuselage (nose points toward -Z!)
  const fuselageProfile = [
    new THREE.Vector2(0.02, -3.1),
    new THREE.Vector2(0.45, -2.5),
    new THREE.Vector2(0.95, -1.2),
    new THREE.Vector2(1.08, 0.2),
    new THREE.Vector2(0.82, 1.55),
    new THREE.Vector2(0.42, 2.35),
    new THREE.Vector2(0.02, 2.55),
  ];
  const fuselageGeo = new THREE.LatheGeometry(fuselageProfile, 16);
  fuselageGeo.rotateX(Math.PI / 2);
  fuselageGeo.scale(1.18, 0.62, 1.0);
  const fuselage = new THREE.Mesh(fuselageGeo, hullMat);
  fuselage.castShadow = true;
  fuselage.receiveShadow = true;
  bodyPivot.add(fuselage);

  // 2. Sculpted vermilion racing nose bow
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.54, 1.6, 12), coralMat);
  nose.rotation.x = -Math.PI / 2;
  nose.scale.set(1.1, 1.0, 0.6);
  nose.position.set(0, 0.02, -2.65);
  bodyPivot.add(nose);

  // 3. Optical Glass Cockpit Canopy
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.76, 16, 12), glassMat);
  canopy.scale.set(0.86, 0.56, 1.62);
  canopy.position.set(0, 0.42, -0.35);
  canopy.castShadow = true;
  bodyPivot.add(canopy);

  // 4. Brushed-brass cockpit collar & pilot scarf fin
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.09, 8, 22), brassMat);
  collar.rotation.x = Math.PI / 2;
  collar.scale.set(0.92, 1.62, 1.0);
  collar.position.set(0, 0.34, -0.35);
  bodyPivot.add(collar);

  // 5. Dorsal stabilizing tail fin
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(1.7, 0);
  finShape.lineTo(2.15, 0.95);
  finShape.lineTo(1.15, 0.95);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelSize: 0.04,
    bevelThickness: 0.04,
    bevelSegments: 1,
  });
  finGeo.translate(-0.85, 0, -0.07);
  finGeo.rotateY(-Math.PI / 2);
  const tailFin = new THREE.Mesh(finGeo, coralMat);
  tailFin.position.set(0, 0.32, 1.25);
  tailFin.castShadow = true;
  bodyPivot.add(tailFin);

  // 6. Twin articulated outboard turbine pods
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.18, 0.65), brassMat);
    strut.position.set(side * 1.12, 0.0, 1.15);
    bodyPivot.add(strut);

    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 1.85, 14), darkMetalMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(side * 1.56, 0.02, 1.28);
    pod.castShadow = true;
    bodyPivot.add(pod);

    const intakeRing = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.06, 8, 18), brassMat);
    intakeRing.position.set(side * 1.56, 0.02, 0.36);
    bodyPivot.add(intakeRing);

    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.34, 14), thrusterMat);
    glow.position.set(side * 1.56, 0.02, 2.22);
    bodyPivot.add(glow);
  }

  // 7. Folding Left & Right Solar Airfoil Wings
  const buildWing = (side: -1 | 1): THREE.Group => {
    const wg = new THREE.Group();
    wg.position.set(side * 1.0, 0.08, 0.15);

    const shape = new THREE.Shape();
    shape.moveTo(0, 0.65);
    shape.lineTo(3.45 * side, -0.55);
    shape.lineTo(3.2 * side, -1.2);
    shape.lineTo(0, -0.82);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.11,
      bevelEnabled: true,
      bevelSize: 0.04,
      bevelThickness: 0.04,
      bevelSegments: 1,
    });
    geo.rotateX(-Math.PI / 2);
    const blade = new THREE.Mesh(geo, hullMat);
    blade.castShadow = true;
    wg.add(blade);

    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.06, 0.68), solarMat);
    panel.position.set(side * 1.65, 0.11, 0.15);
    panel.rotation.y = side * -0.26;
    wg.add(panel);

    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.72), coralMat);
    tip.position.set(side * 3.25, 0.09, 0.85);
    wg.add(tip);

    return wg;
  };
  const leftWing = buildWing(-1);
  const rightWing = buildWing(1);
  bodyPivot.add(leftWing, rightWing);

  // 8. Underside repulsor hover ring
  const repulsor = new THREE.Mesh(new THREE.RingGeometry(0.55, 1.15, 22), repulsorMat);
  repulsor.rotation.x = -Math.PI / 2;
  repulsor.position.y = -0.34;
  bodyPivot.add(repulsor);

  // 9. Soft radial contact shadow plane grounded directly on terrain/water below
  const shadowGeo = new THREE.PlaneGeometry(7.2, 7.2);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: tex.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.08;

  const _cAqua = new THREE.Color(0x28e2d4);
  const _cGold = new THREE.Color(0xffb547);
  const _cBoost = new THREE.Color(0xff6f4a);
  let curSpread = 0.25;

  const updateVisuals = (
    dt: number,
    timeSec: number,
    wingSpread: number,
    boostAmt: number,
    pitch: number,
    roll: number,
    surfaceY: number,
    craftY: number
  ) => {
    curSpread = THREE.MathUtils.damp(curSpread, wingSpread, 7.5, Math.max(dt, 0.001));
    // Tuck wings sleekly backward when skimming water; spread wide when gliding!
    const sweepAngle = THREE.MathUtils.lerp(0.62, -0.06, curSpread);
    leftWing.rotation.y = sweepAngle;
    rightWing.rotation.y = -sweepAngle;
    leftWing.rotation.z = THREE.MathUtils.lerp(-0.14, 0.08, curSpread);
    rightWing.rotation.z = THREE.MathUtils.lerp(0.14, -0.08, curSpread);

    const bob = Math.sin(timeSec * 3.8) * 0.07 * (1 - curSpread);
    bodyPivot.position.y = bob;
    bodyPivot.rotation.set(pitch, 0, roll);

    // Thruster glow shifts from serene turquoise -> fiery solstice amber on boost
    thrusterMat.color.copy(_cAqua).lerp(_cGold, boostAmt * 0.7).lerp(_cBoost, Math.max(0, boostAmt - 0.5) * 2);
    thrusterMat.emissive.copy(thrusterMat.color);
    thrusterMat.emissiveIntensity = 1.4 + boostAmt * 2.6 + Math.sin(timeSec * 22) * 0.12;

    const alt = Math.max(0, craftY - surfaceY);
    repulsorMat.opacity = THREE.MathUtils.clamp(0.55 - alt * 0.055, 0.08, 0.6) + boostAmt * 0.25;
    repulsorMat.color.copy(_cAqua).lerp(_cGold, boostAmt);

    // Grounded contact shadow follows surface height & softens with altitude
    contactShadow.position.set(root.position.x, surfaceY + 0.14, root.position.z);
    const shScale = THREE.MathUtils.clamp(1 + alt * 0.08, 0.9, 2.2);
    contactShadow.scale.setScalar(shScale);
    shadowMat.opacity = THREE.MathUtils.clamp(0.6 - alt * 0.025, 0.06, 0.62);
  };

  return {
    root,
    bodyPivot,
    leftWing,
    rightWing,
    thrusterMat,
    repulsorMat,
    contactShadow,
    updateVisuals,
  };
}

/**
 * Zero-GC Instanced Particle System for sea-spray wake, golden dust, air contrails,
 * ring bursts, relic sparkles, and water splashes.
 */
export class ParticlePool {
  public readonly mesh: THREE.InstancedMesh;
  private readonly maxCount = 260;
  private readonly posX = new Float32Array(260);
  private readonly posY = new Float32Array(260);
  private readonly posZ = new Float32Array(260);
  private readonly velX = new Float32Array(260);
  private readonly velY = new Float32Array(260);
  private readonly velZ = new Float32Array(260);
  private readonly life = new Float32Array(260);
  private readonly maxLife = new Float32Array(260);
  private readonly size = new Float32Array(260);
  private cursor = 0;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();

  constructor(scene: THREE.Scene) {
    const geo = new THREE.IcosahedronGeometry(0.5, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.maxCount);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < this.maxCount; i++) {
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.color.setHex(0xffffff));
    }
    scene.add(this.mesh);
  }

  public spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    duration: number,
    startSize: number,
    hex: number
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.maxCount;
    this.posX[i] = x;
    this.posY[i] = y;
    this.posZ[i] = z;
    this.velX[i] = vx;
    this.velY[i] = vy;
    this.velZ[i] = vz;
    this.life[i] = duration;
    this.maxLife[i] = duration;
    this.size[i] = startSize;
    this.color.setHex(hex);
    this.mesh.setColorAt(i, this.color);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public burst(x: number, y: number, z: number, count: number, speed: number, hex: number, startSize = 0.75): void {
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + Math.random() * 0.4;
      const elev = (Math.random() - 0.15) * 1.1;
      const s = speed * (0.55 + Math.random() * 0.65);
      this.spawn(
        x,
        y,
        z,
        Math.cos(a) * s,
        Math.sin(elev) * s + 1.5,
        Math.sin(a) * s,
        0.55 + Math.random() * 0.4,
        startSize,
        hex
      );
    }
  }

  public update(dt: number): void {
    let dirty = false;
    for (let i = 0; i < this.maxCount; i++) {
      if (this.life[i] <= 0) continue;
      dirty = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.dummy.scale.setScalar(0.0001);
        this.dummy.position.set(0, -50, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      this.velY[i] -= 4.5 * dt;
      this.posX[i] += this.velX[i] * dt;
      this.posY[i] += this.velY[i] * dt;
      this.posZ[i] += this.velZ[i] * dt;
      const t = this.life[i] / this.maxLife[i];
      const sc = Math.max(0.01, this.size[i] * (0.35 + (1 - t) * 0.9) * t);
      this.dummy.position.set(this.posX[i], this.posY[i], this.posZ[i]);
      this.dummy.scale.setScalar(sc);
      this.dummy.rotation.set(t * 2, t * 3, 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
