import * as THREE from 'three';
import { CLASSIC_ASSETS } from 'virtual:classic-assets';
import { resolvePublicAssetUrl } from '../data/cars';
import { getLiveryTexture } from '../engine/liveryTexture';
import { getCarFlakeNormalMap } from '../engine/pbrTextures';
import { CarConfig, ExhaustFlameConfig, LiveryConfig } from '../types/game';
import { getSharedGltfLoader } from './glbInspector';

export type WheelSlotKey = 'fl' | 'fr' | 'rl' | 'rr';

export interface WheelRigSlot {
  /** Neutral pivot centered at the wheel's geometric center (suspension Y offset & front steering Y) */
  pivot: THREE.Group;
  /** Child group for wheel rolling rotation around X axis so steering & rolling never fight GLB transforms */
  spinGroup: THREE.Group;
  /** Rest local position relative to chassis root */
  baseLocalPos: THREE.Vector3;
  radius: number;
}

export interface CarLoadDebugStatus {
  carId: string;
  carLabel: string;
  loadSource: 'GLB' | 'FALLBACK_BOX';
  requestedUrl: string;
  httpStatus: string;
  meshCount: number;
  triangleCount: number;
}

export interface ClassicCarRig {
  car: CarConfig;
  source: 'glb' | 'procedural';
  loadStatus: CarLoadDebugStatus;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: Record<WheelSlotKey, WheelRigSlot>;
  frontWheels: THREE.Object3D[];
  allWheels: THREE.Object3D[];
  brakeLightMaterials: THREE.MeshStandardMaterial[];
  reverseLightMaterials: THREE.MeshStandardMaterial[];
  flameMeshes: THREE.Mesh[];
  headlightSpot: THREE.SpotLight | null;
  setExhaustIntensity: (intensity: number, time: number) => void;
  setBraking: (braking: boolean) => void;
  /** Smoothly animates brake & reverse taillight emissive intensities */
  setLights: (brakeAmount: number, reverseAmount: number, dt: number) => void;
  /** Returns each wheel's world position relative to the chassis origin (zero per-frame heap churn) */
  getWheelWorldPositionsRelativeToChassis: () => Record<'FL' | 'FR' | 'RL' | 'RR', [number, number, number]>;
  dispose: () => void;
}

function countVisibleGeometryStats(root: THREE.Object3D): { meshCount: number; triangleCount: number } {
  let meshCount = 0;
  let triangleCount = 0;
  root.traverseVisible((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (mesh.name === 'contact_shadow') return;
    const geo = mesh.geometry;
    if (!geo) return;
    meshCount += 1;
    if (geo.index) {
      triangleCount += Math.floor(geo.index.count / 3);
    } else if (geo.attributes.position) {
      triangleCount += Math.floor(geo.attributes.position.count / 3);
    }
  });
  return { meshCount, triangleCount };
}

// Pre-allocated scratch math objects shared outside animation loops
const _scratchChassisWorld = new THREE.Vector3();
const _scratchWheelWorld = new THREE.Vector3();
const _scratchInvChassisQuat = new THREE.Quaternion();
const _scratchBox = new THREE.Box3();
const _scratchSize = new THREE.Vector3();
const _scratchCenter = new THREE.Vector3();

// Shared cached contact shadow texture (loads public/textures/contact-shadow.png or falls back to procedural canvas)
let sharedContactShadowTex: THREE.Texture | null = null;
const sharedTextureLoader = new THREE.TextureLoader();

function createProceduralContactShadow(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 256, 26, 128, 256, 224);
  grad.addColorStop(0, 'rgba(4,6,10,0.82)');
  grad.addColorStop(0.55, 'rgba(4,6,10,0.46)');
  grad.addColorStop(1, 'rgba(4,6,10,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getContactShadowTexture(): THREE.Texture {
  if (sharedContactShadowTex) return sharedContactShadowTex;
  if (CLASSIC_ASSETS.hasContactShadow) {
    const url = resolvePublicAssetUrl('/textures/contact-shadow.png');
    sharedContactShadowTex = sharedTextureLoader.load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
      },
      undefined,
      () => {
        console.warn('[CarRigBuilder] Failed to load /textures/contact-shadow.png; using canvas fallback.');
      }
    );
    return sharedContactShadowTex;
  }
  sharedContactShadowTex = createProceduralContactShadow();
  return sharedContactShadowTex;
}

function makePlateTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 88);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 52);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Creates the standardized PBR material palette for a classic car entry */
function createCarMaterialSet(car: CarConfig, livery: LiveryConfig, ownedTextures: THREE.Texture[]) {
  const isCustomLivery = livery.id !== 'stock-clean';
  const isMatte = isCustomLivery && livery.roughness > 0.7;
  const bodyTex = isCustomLivery ? getLiveryTexture(livery, car.paintColor) : null;
  const flakeNormal = getCarFlakeNormalMap();

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: isCustomLivery ? '#ffffff' : car.paintColor,
    map: bodyTex ?? undefined,
    normalMap: flakeNormal,
    normalScale: new THREE.Vector2(0.14, 0.14),
    metalness: isMatte ? 0.18 : car.metalness,
    roughness: isMatte ? 0.74 : car.roughness,
    clearcoat: isMatte ? 0.15 : car.clearcoat,
    clearcoatRoughness: isMatte ? 0.52 : car.clearcoatRoughness,
    reflectivity: 1.0,
    envMapIntensity: 1.35,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0e1726',
    metalness: 0.08,
    roughness: 0.05,
    transmission: 0.55,
    ior: 1.5,
    thickness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.88,
    envMapIntensity: 1.6,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: '#dce3ec',
    metalness: 0.92,
    roughness: 0.2,
    envMapIntensity: 1.45,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: '#1b1d21',
    metalness: 0.05,
    roughness: 0.82,
    envMapIntensity: 0.7,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: '#16181e',
    metalness: 0.35,
    roughness: 0.54,
    envMapIntensity: 1.0,
  });

  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: '#f1f5f9',
    metalness: 0.96,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.8,
  });

  const interiorMat = new THREE.MeshStandardMaterial({
    color: '#1b1e26',
    roughness: 0.86,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fffbeb',
    emissive: '#fef08a',
    emissiveIntensity: 2.1,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: '#c81e1e',
    emissive: '#dc2626',
    emissiveIntensity: 0.65,
    roughness: 0.22,
  });

  const amberLightMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#d97706',
    emissiveIntensity: 0.6,
  });

  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    emissive: '#f8fafc',
    emissiveIntensity: 0.15,
    roughness: 0.2,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: livery.accentColor || car.accentColor,
    metalness: 0.45,
    roughness: 0.28,
  });

  // Note: bodyTex is cached inside liveryTexture.ts so don't dispose shared cached textures
  void ownedTextures;

  return {
    paintMat,
    glassMat,
    rimMat,
    tireMat,
    trimMat,
    chromeMat,
    interiorMat,
    headlightMat,
    brakeLightMat,
    amberLightMat,
    reverseLightMat,
    accentMat,
  };
}

/**
 * Classifies a GLB node/mesh name into a wheel corner (case-insensitive),
 * excluding steering wheels and brake calipers.
 */
function matchWheelSlotName(name: string): WheelSlotKey | null {
  const n = name.toLowerCase();
  if (/steering|caliper|calliper|disc|rotor/.test(n)) return null;
  if (!/wheel|tyre|tire|rim|hub/.test(n)) return null;
  if (/(\b|_|wheel)fl(\b|_|\d)|front[\s_-]*(left|l)(\b|_|\d)|left[\s_-]*front|f_l/.test(n)) return 'fl';
  if (/(\b|_|wheel)fr(\b|_|\d)|front[\s_-]*(right|r)(\b|_|\d)|right[\s_-]*front|f_r/.test(n)) return 'fr';
  if (/(\b|_|wheel)(rl|bl)(\b|_|\d)|(rear|back)[\s_-]*(left|l)(\b|_|\d)|left[\s_-]*(rear|back)|r_l/.test(n)) return 'rl';
  if (/(\b|_|wheel)(rr|br)(\b|_|\d)|(rear|back)[\s_-]*(right|r)(\b|_|\d)|right[\s_-]*(rear|back)|r_r/.test(n)) return 'rr';
  return null;
}

function findWheelSlotInAncestors(obj: THREE.Object3D, stopAt: THREE.Object3D): WheelSlotKey | null {
  let cur: THREE.Object3D | null = obj;
  while (cur && cur !== stopAt) {
    const slot = matchWheelSlotName(cur.name);
    if (slot) return slot;
    cur = cur.parent;
  }
  return null;
}

/**
 * Re-parents a set of GLB meshes belonging to one wheel into a neutral pivot group
 * centered at their exact geometric center so steering (Y) & rolling (X) never fight GLB transforms.
 */
function wrapWheelMeshesIntoPivot(
  chassisRoot: THREE.Group,
  meshes: THREE.Object3D[]
): WheelRigSlot {
  chassisRoot.updateMatrixWorld(true);
  _scratchBox.makeEmpty();
  for (const m of meshes) {
    _scratchBox.expandByObject(m);
  }
  _scratchBox.getCenter(_scratchCenter);
  _scratchBox.getSize(_scratchSize);
  const radius = Math.max(0.26, Math.min(0.45, _scratchSize.y * 0.5));

  const localCenter = _scratchCenter.clone();
  chassisRoot.worldToLocal(localCenter);

  const pivot = new THREE.Group();
  pivot.name = 'wheel_pivot';
  pivot.position.copy(localCenter);

  const spinGroup = new THREE.Group();
  spinGroup.name = 'wheel_spin';
  pivot.add(spinGroup);
  chassisRoot.add(pivot);
  pivot.updateMatrixWorld(true);

  for (const m of meshes) {
    spinGroup.attach(m);
  }

  return {
    pivot,
    spinGroup,
    baseLocalPos: localCenter.clone(),
    radius,
  };
}

/**
 * Builds an immediately recognizable sculpted PBR silhouette for one of the 4 classic cars
 * when the external `.glb` has not been dropped into `public/models/` yet.
 */
function populateProceduralClassicCar(
  car: CarConfig,
  mats: ReturnType<typeof createCarMaterialSet>,
  bodyGroup: THREE.Group,
  root: THREE.Group,
  plateText: string,
  ownedTextures: THREE.Texture[]
): Record<WheelSlotKey, WheelRigSlot> {
  const L = car.targetLength;
  const halfL = L * 0.5;
  const isF40 = car.silhouette === 'ferrari-f40';
  const is930 = car.silhouette === 'porsche-930';
  const isR32 = car.silhouette === 'skyline-r32';
  const isE30 = car.silhouette === 'bmw-e30-m3';

  const W = isF40 ? 1.98 : is930 ? 1.82 : isR32 ? 1.78 : 1.72;
  const roofH = isF40 ? 1.13 : is930 ? 1.28 : isR32 ? 1.33 : 1.36;

  // Sculpted side profile per iconic classic
  const lowerShape = new THREE.Shape();
  if (isF40) {
    // Low aggressive wedge supercar profile
    lowerShape.moveTo(-halfL, 0.18);
    lowerShape.lineTo(halfL, 0.18);
    lowerShape.lineTo(halfL + 0.04, 0.42);
    lowerShape.lineTo(halfL - 0.18, 0.58);
    lowerShape.lineTo(halfL * 0.34, 0.72);
    lowerShape.lineTo(-halfL * 0.44, 0.78);
    lowerShape.lineTo(-halfL + 0.02, 0.76);
    lowerShape.lineTo(-halfL - 0.03, 0.46);
  } else if (is930) {
    // Classic 911 sloping frog-eye hood + rounded turbo rear fenders
    lowerShape.moveTo(-halfL, 0.21);
    lowerShape.lineTo(halfL, 0.21);
    lowerShape.lineTo(halfL + 0.04, 0.48);
    lowerShape.lineTo(halfL - 0.16, 0.68);
    lowerShape.lineTo(halfL * 0.32, 0.80);
    lowerShape.lineTo(-halfL * 0.46, 0.84);
    lowerShape.lineTo(-halfL + 0.04, 0.72);
    lowerShape.lineTo(-halfL - 0.03, 0.46);
  } else if (isR32) {
    // Crisp 1989 Skyline GT-R R32 long-hood JDM coupe
    lowerShape.moveTo(-halfL, 0.21);
    lowerShape.lineTo(halfL, 0.21);
    lowerShape.lineTo(halfL + 0.04, 0.50);
    lowerShape.lineTo(halfL - 0.12, 0.72);
    lowerShape.lineTo(halfL * 0.28, 0.82);
    lowerShape.lineTo(-halfL * 0.52, 0.86);
    lowerShape.lineTo(-halfL + 0.02, 0.82);
    lowerShape.lineTo(-halfL - 0.04, 0.50);
  } else {
    // BMW E30 M3 boxy DTM notchback + flared arches
    lowerShape.moveTo(-halfL, 0.22);
    lowerShape.lineTo(halfL, 0.22);
    lowerShape.lineTo(halfL + 0.03, 0.56);
    lowerShape.lineTo(halfL - 0.08, 0.74);
    lowerShape.lineTo(halfL * 0.26, 0.82);
    lowerShape.lineTo(-halfL * 0.54, 0.86);
    lowerShape.lineTo(-halfL + 0.02, 0.83);
    lowerShape.lineTo(-halfL - 0.03, 0.52);
  }
  lowerShape.closePath();

  const lowerGeo = new THREE.ExtrudeGeometry(lowerShape, {
    depth: W - 0.14,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.07,
    bevelThickness: 0.07,
  });
  lowerGeo.translate(0, 0, -(W - 0.14) * 0.5);
  lowerGeo.rotateY(-Math.PI / 2);
  const lowerMesh = new THREE.Mesh(lowerGeo, mats.paintMat);
  lowerMesh.name = 'body_chassis';
  lowerMesh.castShadow = true;
  lowerMesh.receiveShadow = true;
  bodyGroup.add(lowerMesh);

  // Sculpted greenhouse cabin
  const cabW = W * (isF40 ? 0.72 : 0.78);
  const cabFront = isF40 ? halfL * 0.36 : halfL * 0.28;
  const cabRoofFront = isF40 ? halfL * 0.06 : is930 ? halfL * 0.02 : halfL * 0.04;
  const cabRoofRear = is930 ? -halfL * 0.36 : isE30 ? -halfL * 0.42 : -halfL * 0.46;
  const cabRear = is930 ? -halfL * 0.86 : isE30 ? -halfL * 0.68 : -halfL * 0.76;

  const glassShape = new THREE.Shape();
  glassShape.moveTo(cabRear, isF40 ? 0.73 : 0.81);
  glassShape.lineTo(cabFront, isF40 ? 0.70 : 0.79);
  glassShape.lineTo(cabRoofFront, roofH - 0.04);
  glassShape.lineTo(cabRoofRear, roofH - 0.03);
  glassShape.closePath();

  const glassGeo = new THREE.ExtrudeGeometry(glassShape, {
    depth: cabW - 0.12,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.035,
    bevelThickness: 0.035,
  });
  glassGeo.translate(0, 0, -(cabW - 0.12) * 0.5);
  glassGeo.rotateY(-Math.PI / 2);
  const glassMesh = new THREE.Mesh(glassGeo, mats.glassMat);
  glassMesh.name = 'window_greenhouse';
  bodyGroup.add(glassMesh);

  // Painted Roof Cap
  const roofLen = Math.max(0.4, cabRoofFront - cabRoofRear);
  const roofCenterZ = (cabRoofFront + cabRoofRear) * 0.5;
  const roofMesh = new THREE.Mesh(
    new THREE.BoxGeometry(cabW * 0.96, 0.065, roofLen + 0.08),
    mats.paintMat
  );
  roofMesh.name = 'body_roof';
  roofMesh.position.set(0, roofH, roofCenterZ);
  roofMesh.castShadow = true;
  bodyGroup.add(roofMesh);

  // A/C-pillars + side mirrors + classic wide fender flares
  const beltY = isF40 ? 0.72 : 0.80;
  const roofY = roofH - 0.03;
  const dyPillar = Math.max(0.24, roofY - beltY);
  const cDz = Math.abs(cabRoofRear - cabRear);
  const aDz = Math.abs(cabFront - cabRoofFront);
  const cLen = Math.hypot(dyPillar, cDz) * 0.94;
  const aLen = Math.hypot(dyPillar, aDz) * 0.94;
  const cTilt = Math.atan2(cDz, dyPillar);
  const aTilt = -Math.atan2(aDz, dyPillar);

  for (const sx of [-1, 1]) {
    const px = sx * (cabW * 0.44);
    const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.075, cLen, 0.09), mats.paintMat);
    cPillar.position.set(px, (roofY + beltY) * 0.5, (cabRoofRear + cabRear) * 0.5);
    cPillar.rotation.x = cTilt;
    bodyGroup.add(cPillar);

    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.068, aLen, 0.075), mats.paintMat);
    aPillar.position.set(px, (roofY + beltY) * 0.5, (cabRoofFront + cabFront) * 0.5);
    aPillar.rotation.x = aTilt;
    bodyGroup.add(aPillar);

    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.15), mats.paintMat);
    mirror.position.set(sx * (W * 0.5 + 0.07), isF40 ? 0.80 : 0.92, cabFront - 0.16);
    bodyGroup.add(mirror);

    // Signature wide box fenders for E30 M3 & Porsche 930 Turbo rear haunches
    if (isE30 || is930) {
      const flare = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.34, 0.96),
        mats.paintMat
      );
      flare.position.set(sx * (W * 0.5 + 0.02), 0.48, -halfL * 0.58);
      bodyGroup.add(flare);
      if (isE30) {
        const frontFlare = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.32, 0.86), mats.paintMat);
        frontFlare.position.set(sx * (W * 0.5 + 0.015), 0.47, halfL * 0.58);
        bodyGroup.add(frontFlare);
      }
    }

    // Side NACA ducts on Ferrari F40
    if (isF40) {
      const duct = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.62), mats.trimMat);
      duct.position.set(sx * (W * 0.5 + 0.01), 0.56, -0.25);
      bodyGroup.add(duct);
    }

    // Side skirts
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, L * 0.52), mats.trimMat);
    skirt.position.set(sx * (W * 0.5 + 0.01), 0.22, 0);
    bodyGroup.add(skirt);
  }

  // Interior bucket seats + dashboard (visible through tinted transmissive glass)
  for (const sx of [-0.34, 0.34]) {
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.11), mats.interiorMat);
    backrest.position.set(sx, isF40 ? 0.78 : 0.90, -0.22);
    backrest.rotation.x = -0.18;
    bodyGroup.add(backrest);

    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.09), mats.interiorMat);
    headrest.position.set(sx, isF40 ? 1.01 : 1.16, -0.28);
    bodyGroup.add(headrest);
  }
  const dash = new THREE.Mesh(new THREE.BoxGeometry(cabW * 0.84, 0.16, 0.34), mats.interiorMat);
  dash.position.set(0, isF40 ? 0.72 : 0.84, cabFront - 0.34);
  bodyGroup.add(dash);

  // Iconic Car-Specific Spoilers & Wings
  if (isF40) {
    // Tall body-colored integrated Ferrari F40 rear wing + vertical endplates
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(W * 1.01, 0.065, 0.34), mats.paintMat);
    wingBlade.position.set(0, 1.14, -halfL + 0.18);
    bodyGroup.add(wingBlade);
    for (const sx of [-1, 1]) {
      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.40), mats.paintMat);
      endplate.position.set(sx * (W * 0.48), 0.95, -halfL + 0.19);
      bodyGroup.add(endplate);
    }
    // Engine bay louvres behind cabin
    for (let i = 0; i < 4; i++) {
      const louvre = new THREE.Mesh(new THREE.BoxGeometry(cabW * 0.84, 0.025, 0.08), mats.trimMat);
      louvre.position.set(0, 0.81, -0.55 - i * 0.24);
      bodyGroup.add(louvre);
    }
  } else if (is930) {
    // Iconic Porsche 930 Turbo black-lipped Whale-Tail
    const baseDeck = new THREE.Mesh(new THREE.BoxGeometry(W * 0.84, 0.07, 0.56), mats.paintMat);
    baseDeck.position.set(0, 0.84, -halfL + 0.36);
    bodyGroup.add(baseDeck);
    const rubberLip = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.09, 0.62), mats.trimMat);
    rubberLip.position.set(0, 0.88, -halfL + 0.34);
    bodyGroup.add(rubberLip);
  } else if (isR32) {
    // Skyline GT-R R32 sleek body-colored pedestal wing
    const wing = new THREE.Mesh(new THREE.BoxGeometry(W * 0.96, 0.06, 0.24), mats.paintMat);
    wing.position.set(0, 1.03, -halfL + 0.18);
    bodyGroup.add(wing);
    for (const sx of [-0.56, 0.56]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.19, 0.16), mats.paintMat);
      strut.position.set(sx, 0.93, -halfL + 0.18);
      bodyGroup.add(strut);
    }
  } else if (isE30) {
    // BMW E30 M3 Sport Evolution box wing + Motorsport tricolor front accent
    const wing = new THREE.Mesh(new THREE.BoxGeometry(W * 0.95, 0.065, 0.22), mats.paintMat);
    wing.position.set(0, 1.04, -halfL + 0.14);
    bodyGroup.add(wing);
    const gurney = new THREE.Mesh(new THREE.BoxGeometry(W * 0.95, 0.04, 0.05), mats.trimMat);
    gurney.position.set(0, 1.08, -halfL + 0.05);
    bodyGroup.add(gurney);
    for (const sx of [-0.58, 0.58]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.20, 0.16), mats.paintMat);
      strut.position.set(sx, 0.94, -halfL + 0.14);
      bodyGroup.add(strut);
    }
    // Iconic Twin BMW Kidney Grille
    for (const sx of [-0.11, 0.11]) {
      const kidney = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.06), mats.trimMat);
      kidney.position.set(sx, 0.57, halfL + 0.07);
      bodyGroup.add(kidney);
    }
    // Motorsport diagonal stripes along side
    const mStripeColors = ['#38bdf8', '#1d4ed8', '#dc2626'];
    mStripeColors.forEach((hex, idx) => {
      const sm = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.35 });
      for (const sx of [-1, 1]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.06, L * 0.72), sm);
        strip.position.set(sx * (W * 0.495), 0.39 + idx * 0.055, 0);
        bodyGroup.add(strip);
      }
    });
  }

  // Front Lip & Rear Bumper Diffuser
  const frontLip = new THREE.Mesh(new THREE.BoxGeometry(W + 0.03, 0.10, 0.22), mats.trimMat);
  frontLip.position.set(0, 0.22, halfL + 0.04);
  bodyGroup.add(frontLip);

  const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.13, 0.14), mats.trimMat);
  rearDiffuser.position.set(0, 0.30, -halfL - 0.09);
  bodyGroup.add(rearDiffuser);

  // Headlights (round frog-eyes for 930, quad round for E30, sleek housings for F40/R32)
  if (is930) {
    for (const sx of [-0.58, 0.58]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.22, 16), mats.paintMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(sx, 0.66, halfL - 0.12);
      bodyGroup.add(pod);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 16), mats.headlightMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(sx, 0.66, halfL + 0.01);
      bodyGroup.add(lens);
    }
  } else {
    for (const sx of [-0.58, 0.58]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.08), mats.headlightMat);
      hl.position.set(sx, isF40 ? 0.48 : 0.58, halfL + 0.07);
      bodyGroup.add(hl);
    }
  }

  // Signature Taillight Clusters (with separate brakeLightMat & reverseLightMat for Step 5!)
  const rearHousing = new THREE.Mesh(new THREE.BoxGeometry(W * 0.90, 0.21, 0.06), mats.trimMat);
  rearHousing.position.set(0, isF40 ? 0.58 : 0.62, -halfL - 0.09);
  bodyGroup.add(rearHousing);

  if (isF40 || isR32) {
    // Iconic Quad Round Taillights (Ferrari F40 & Nissan Skyline GT-R R32!)
    const offsets = [-W * 0.36, -W * 0.22, W * 0.22, W * 0.36];
    for (const ox of offsets) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.06, 18), mats.brakeLightMat);
      ring.name = 'taillight_brake';
      ring.rotation.x = Math.PI / 2;
      ring.position.set(ox, isF40 ? 0.59 : 0.63, -halfL - 0.115);
      bodyGroup.add(ring);
    }
    for (const sx of [-0.30, 0.30]) {
      const rev = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.05), mats.reverseLightMat);
      rev.name = 'reverse_light';
      rev.position.set(sx, isF40 ? 0.48 : 0.53, -halfL - 0.115);
      bodyGroup.add(rev);
    }
  } else if (is930) {
    // Iconic Full-Width Porsche 930 Red Reflector Light Bar
    const bar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, 0.13, 0.06), mats.brakeLightMat);
    bar.name = 'taillight_brake';
    bar.position.set(0, 0.60, -halfL - 0.11);
    bodyGroup.add(bar);
    for (const sx of [-0.42, 0.42]) {
      const rev = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.05), mats.reverseLightMat);
      rev.name = 'reverse_light';
      rev.position.set(sx, 0.52, -halfL - 0.115);
      bodyGroup.add(rev);
    }
  } else {
    // Classic BMW E30 M3 Horizontal Split Taillights
    for (const sx of [-1, 1]) {
      const brake = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.06), mats.brakeLightMat);
      brake.name = 'taillight_brake';
      brake.position.set(sx * (W * 0.30), 0.64, -halfL - 0.11);
      bodyGroup.add(brake);

      const amber = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.06, 0.055), mats.amberLightMat);
      amber.position.set(sx * (W * 0.40), 0.69, -halfL - 0.115);
      bodyGroup.add(amber);

      const rev = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.055), mats.reverseLightMat);
      rev.name = 'reverse_light';
      rev.position.set(sx * 0.28, 0.56, -halfL - 0.115);
      bodyGroup.add(rev);
    }
  }

  // Readable Rear License Plate
  const plateTex = makePlateTexture(plateText);
  ownedTextures.push(plateTex);
  const plateMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.48, 0.18),
    new THREE.MeshBasicMaterial({ map: plateTex })
  );
  plateMesh.position.set(0, isF40 ? 0.48 : 0.54, -halfL - 0.13);
  plateMesh.rotation.y = Math.PI;
  bodyGroup.add(plateMesh);

  // Neutral-Pivot 4-Wheel Assembly (FL, FR, RL, RR — right = -X, left = +X in +Z forward convention)
  const wheelZFront = halfL * 0.61;
  const wheelZRear = -halfL * 0.59;
  const wheelX = W * 0.47;
  const wheelRadius = 0.35;

  const slotSpecs: Array<{ key: WheelSlotKey; x: number; z: number }> = [
    { key: 'fl', x: wheelX, z: wheelZFront },
    { key: 'fr', x: -wheelX, z: wheelZFront },
    { key: 'rl', x: wheelX, z: wheelZRear },
    { key: 'rr', x: -wheelX, z: wheelZRear },
  ];

  const wheels = {} as Record<WheelSlotKey, WheelRigSlot>;
  for (const spec of slotSpecs) {
    const pivot = new THREE.Group();
    pivot.name = `wheel_pivot_${spec.key.toUpperCase()}`;
    pivot.position.set(spec.x, wheelRadius, spec.z);

    const spinGroup = new THREE.Group();
    spinGroup.name = `wheel_spin_${spec.key.toUpperCase()}`;

    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.27, 22),
      mats.tireMat
    );
    tire.name = `tire_${spec.key.toUpperCase()}`;
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    spinGroup.add(tire);

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius * 0.66, wheelRadius * 0.66, 0.285, 16),
      mats.rimMat
    );
    rim.name = `rim_${spec.key.toUpperCase()}`;
    rim.rotation.z = Math.PI / 2;
    spinGroup.add(rim);

    // Classic 5-spoke / mesh alloy spokes
    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.295, wheelRadius * 1.18, 0.055), mats.rimMat);
      spoke.rotation.x = (s * Math.PI) / 3;
      spinGroup.add(spoke);
    }

    pivot.add(spinGroup);
    root.add(pivot);

    wheels[spec.key] = {
      pivot,
      spinGroup,
      baseLocalPos: new THREE.Vector3(spec.x, wheelRadius, spec.z),
      radius: wheelRadius,
    };
  }

  return wheels;
}

/**
 * Reusable Car Rig Builder (Step 3):
 * - Builds an immediately renderable sculpted PBR rig for the car from `src/data/cars.ts`
 * - If the matching GLB exists in `public/models/<car>.glb`, loads it asynchronously via the
 *   shared `GLTFLoader + DRACOLoader`, normalizes scale to `car.targetLength`, applies PBR
 *   materials by mesh/material name matching, wraps FL/FR/RL/RR wheels in neutral geometric-center
 *   pivots (with bounding-box corner fallback + warning), and seamlessly swaps the visual rig!
 */
export function buildClassicCarRig(
  car: CarConfig,
  livery: LiveryConfig,
  flame: ExhaustFlameConfig,
  plateText = 'KGF-0001',
  withHeadlights = false,
  onLoadStatus?: (status: CarLoadDebugStatus) => void
): ClassicCarRig {
  const root = new THREE.Group();
  root.name = `car_root_${car.id}`;
  const bodyGroup = new THREE.Group();
  bodyGroup.name = `car_body_${car.id}`;
  root.add(bodyGroup);

  const ownedTextures: THREE.Texture[] = [];
  const mats = createCarMaterialSet(car, livery, ownedTextures);

  const brakeLightMaterials: THREE.MeshStandardMaterial[] = [mats.brakeLightMat];
  const reverseLightMaterials: THREE.MeshStandardMaterial[] = [mats.reverseLightMat];

  const L = car.targetLength;
  const halfL = L * 0.5;
  const W = car.silhouette === 'ferrari-f40' ? 1.98 : 1.82;

  // Soft Radial Contact Shadow Plane under chassis
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 1.46, L * 1.24),
    shadowMat
  );
  shadowPlane.name = 'contact_shadow';
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.035;
  root.add(shadowPlane);

  // Build immediate sculpted PBR fallback & neutral 4-wheel pivots
  const wheels = populateProceduralClassicCar(car, mats, bodyGroup, root, plateText, ownedTextures);

  // Exhaust Tips & Dynamic Backfire / Nitro Flames
  const flameMeshes: THREE.Mesh[] = [];
  const outerFlameMat = new THREE.MeshBasicMaterial({
    color: flame.outerColor,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const innerFlameMat = new THREE.MeshBasicMaterial({
    color: flame.innerColor,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const exhaustOffsets = car.silhouette === 'ferrari-f40' ? [-0.22, 0, 0.22] : [-0.44, 0.44];
  for (const ex of exhaustOffsets) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.22, 12), mats.chromeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.24, -halfL - 0.04);
    bodyGroup.add(pipe);

    const outerCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.11 * flame.scale, 1.15 * flame.scale, 10),
      outerFlameMat
    );
    outerCone.rotation.x = -Math.PI / 2;
    outerCone.position.set(ex, 0.24, -halfL - 0.62 * flame.scale);
    outerCone.visible = false;
    bodyGroup.add(outerCone);
    flameMeshes.push(outerCone);

    const innerCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.06 * flame.scale, 0.72 * flame.scale, 8),
      innerFlameMat
    );
    innerCone.rotation.x = -Math.PI / 2;
    innerCone.position.set(ex, 0.24, -halfL - 0.42 * flame.scale);
    innerCone.visible = false;
    bodyGroup.add(innerCone);
    flameMeshes.push(innerCone);
  }

  // Optional Night Headlight SpotLight
  let headlightSpot: THREE.SpotLight | null = null;
  if (withHeadlights) {
    headlightSpot = new THREE.SpotLight('#fff7dc', 45, 75, Math.PI * 0.28, 0.55, 1.3);
    headlightSpot.position.set(0, 1.05, halfL * 0.7);
    const target = new THREE.Object3D();
    target.position.set(0, 0.1, halfL + 28);
    root.add(target);
    headlightSpot.target = target;
    root.add(headlightSpot);
  }

  let currentBrakeEmissive = 0.65;
  let currentReverseEmissive = 0.15;
  let disposed = false;

  const relUrl = resolvePublicAssetUrl(car.modelPath);
  const requestedUrl =
    typeof window !== 'undefined' ? new URL(relUrl, window.location.href).href : relUrl;
  const fallbackStats = countVisibleGeometryStats(root);

  const initialStatus: CarLoadDebugStatus = {
    carId: car.id,
    carLabel: car.label,
    loadSource: 'FALLBACK_BOX',
    requestedUrl,
    httpStatus: 'Fetching GLB...',
    meshCount: fallbackStats.meshCount,
    triangleCount: fallbackStats.triangleCount,
  };

  const rig: ClassicCarRig = {
    car,
    source: 'procedural',
    loadStatus: initialStatus,
    root,
    bodyGroup,
    wheels,
    frontWheels: [wheels.fl.pivot, wheels.fr.pivot],
    allWheels: [
      wheels.fl.spinGroup,
      wheels.fr.spinGroup,
      wheels.rl.spinGroup,
      wheels.rr.spinGroup,
    ],
    brakeLightMaterials,
    reverseLightMaterials,
    flameMeshes,
    headlightSpot,

    setExhaustIntensity: (intensity: number, time: number) => {
      const active = intensity > 0.05;
      for (let i = 0; i < flameMeshes.length; i++) {
        const m = flameMeshes[i];
        m.visible = active;
        if (active) {
          const flicker = 0.8 + Math.sin(time * 52 + i * 2.1) * 0.24;
          m.scale.set(
            0.65 + intensity * 0.45,
            Math.max(0.25, intensity * flicker * 1.2),
            0.65 + intensity * 0.45
          );
        }
      }
    },

    setBraking: (braking: boolean) => {
      rig.setLights(braking ? 1 : 0, 0, 0.12);
    },

    setLights: (brakeAmount: number, reverseAmount: number, dt: number) => {
      const targetBrake = 0.65 + Math.max(0, Math.min(1, brakeAmount)) * 3.15;
      const targetRev = 0.15 + Math.max(0, Math.min(1, reverseAmount)) * 2.85;
      const blend = Math.min(1, Math.max(0.08, dt * 14));
      currentBrakeEmissive += (targetBrake - currentBrakeEmissive) * blend;
      currentReverseEmissive += (targetRev - currentReverseEmissive) * blend;

      for (let i = 0; i < brakeLightMaterials.length; i++) {
        brakeLightMaterials[i].emissiveIntensity = currentBrakeEmissive;
      }
      for (let i = 0; i < reverseLightMaterials.length; i++) {
        reverseLightMaterials[i].emissiveIntensity = currentReverseEmissive;
      }
    },

    getWheelWorldPositionsRelativeToChassis: () => {
      root.updateMatrixWorld(true);
      root.getWorldPosition(_scratchChassisWorld);
      root.getWorldQuaternion(_scratchInvChassisQuat).invert();

      const measure = (slot: WheelRigSlot): [number, number, number] => {
        slot.pivot.getWorldPosition(_scratchWheelWorld);
        _scratchWheelWorld.sub(_scratchChassisWorld).applyQuaternion(_scratchInvChassisQuat);
        return [
          Number(_scratchWheelWorld.x.toFixed(3)),
          Number(_scratchWheelWorld.y.toFixed(3)),
          Number(_scratchWheelWorld.z.toFixed(3)),
        ];
      };

      return {
        FL: measure(rig.wheels.fl),
        FR: measure(rig.wheels.fr),
        RL: measure(rig.wheels.rl),
        RR: measure(rig.wheels.rr),
      };
    },

    dispose: () => {
      disposed = true;
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();

      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (mesh.geometry) geometries.add(mesh.geometry);
          const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of list) {
            if (m) materials.add(m);
          }
        }
      });

      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      ownedTextures.forEach((t) => t.dispose());
    },
  };

  const emitStatus = (next: CarLoadDebugStatus) => {
    rig.loadStatus = next;
    onLoadStatus?.(next);
  };
  emitStatus(initialStatus);

  // ALWAYS attempt real HTTP GLB load (never silently skipped behind a build-time flag!)
  void (async () => {
    try {
      const response = await fetch(requestedUrl);
      if (disposed) return;

      if (!response.ok) {
        const statusText = `HTTP ${response.status} ${response.statusText || 'Not Found'}`.trim();
        console.warn(
          `[CarRigBuilder] ${car.label} GLB request failed (${statusText}) at ${requestedUrl} — using FALLBACK_BOX.`
        );
        emitStatus({
          ...rig.loadStatus,
          loadSource: 'FALLBACK_BOX',
          httpStatus: statusText,
        });
        return;
      }

      const arrayBuffer = await response.arrayBuffer();
      if (disposed) return;

      // Verify binary glTF magic header ("glTF" = 0x46546C67 little-endian) so HTML 404 pages are caught cleanly
      const headerMagic = arrayBuffer.byteLength >= 4 ? new DataView(arrayBuffer).getUint32(0, true) : 0;
      if (headerMagic !== 0x46546c67) {
        const ct = response.headers.get('content-type') ?? 'unknown';
        const errMsg = `HTTP ${response.status} but invalid GLB header (content-type: ${ct})`;
        console.warn(`[CarRigBuilder] ${car.label}: ${errMsg} at ${requestedUrl} — using FALLBACK_BOX.`);
        emitStatus({
          ...rig.loadStatus,
          loadSource: 'FALLBACK_BOX',
          httpStatus: errMsg,
        });
        return;
      }

      const baseDir = requestedUrl.slice(0, requestedUrl.lastIndexOf('/') + 1);
      const gltf = await getSharedGltfLoader().parseAsync(arrayBuffer, baseDir);
      if (disposed) {
        gltf.scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.geometry?.dispose();
            const ms = Array.isArray(m.material) ? m.material : [m.material];
            ms.forEach((mat) => mat?.dispose());
          }
        });
        return;
      }

      const glbScene = gltf.scene;
      glbScene.updateMatrixWorld(true);

      // 1. Auto-align longest horizontal axis to +Z and normalize scale to car.targetLength
      _scratchBox.setFromObject(glbScene);
      _scratchBox.getSize(_scratchSize);
      if (_scratchSize.x > _scratchSize.z * 1.15) {
        glbScene.rotation.y = Math.PI / 2;
        glbScene.updateMatrixWorld(true);
        _scratchBox.setFromObject(glbScene);
        _scratchBox.getSize(_scratchSize);
      }

      const currentLength = Math.max(_scratchSize.z, 0.01);
      const normScale = car.targetLength / currentLength;
      glbScene.scale.multiplyScalar(normScale);
      glbScene.updateMatrixWorld(true);

      // Center horizontally (X, Z) and rest wheels on Y = 0
      _scratchBox.setFromObject(glbScene);
      _scratchBox.getCenter(_scratchCenter);
      glbScene.position.x -= _scratchCenter.x;
      glbScene.position.z -= _scratchCenter.z;
      glbScene.position.y -= _scratchBox.min.y;
      glbScene.updateMatrixWorld(true);

      // 2. Traverse meshes and apply PBR materials by case-insensitive name matching
      const namedWheelBuckets: Record<WheelSlotKey, THREE.Object3D[]> = {
        fl: [],
        fr: [],
        rl: [],
        rr: [],
      };
      const candidateMeshes: THREE.Mesh[] = [];

      glbScene.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const mesh = obj as THREE.Mesh;
        // Fix GLBs exported without vertex normals (e.g. skyline-r32.glb -> otherwise renders pitch black!)
        if (mesh.geometry && !mesh.geometry.attributes.normal) {
          mesh.geometry.computeVertexNormals();
        }
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        candidateMeshes.push(mesh);

        const rawMat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as
          | THREE.MeshStandardMaterial
          | undefined;
        const key = `${mesh.name} ${mesh.parent?.name ?? ''} ${rawMat?.name ?? ''}`.toLowerCase();

        // Ancestor-aware wheel grouping (catches wheel_fl, WheelFL_rims, 3DWheel Front L_47, etc.)
        const slot = findWheelSlotInAncestors(mesh, glbScene);
        if (slot) {
          namedWheelBuckets[slot].push(mesh);
        }

        // PBR material assignment (avoid hijacking brake discs/calipers or stripping embedded UV textures)
        const hasTextureMap = Boolean(rawMat && 'map' in rawMat && rawMat.map);
        const hasBrokenDarkPbr = Boolean(
          rawMat && (rawMat.metalness ?? 0) >= 0.9 && (rawMat.roughness ?? 0) >= 0.85
        );

        if (/reverse|backup.?light/.test(key)) {
          const revMat = mats.reverseLightMat.clone();
          mesh.material = revMat;
          reverseLightMaterials.push(revMat);
        } else if (/tail.?light|rear.?light|stop.?light|brake.?light|lights_red|red_glass/.test(key)) {
          const brkMat = mats.brakeLightMat.clone();
          mesh.material = brkMat;
          brakeLightMaterials.push(brkMat);
        } else if (/glass|window|windshield|windscreen|visor/.test(key) && !/taillight|red_glass|projector/.test(key)) {
          mesh.material = mats.glassMat;
        } else if (/tire|tyre|rubber|tread/.test(key) && !hasTextureMap) {
          mesh.material = mats.tireMat;
        } else if (/rim|wheel.?hub|alloy|spoke/.test(key) && !hasTextureMap && !/sportblack|black/.test(key)) {
          mesh.material = mats.rimMat;
        } else if (
          /body|paint|chassis|hood|bonnet|door|fender|roof|bumper|spoiler|wing|trunk/.test(key) &&
          !/interior|badge|plate|grille|grill|carbon|trim/.test(key)
        ) {
          if (hasTextureMap && rawMat) {
            // Preserve baked GLB textures while boosting automotive clearcoat reflection
            // Strip broken metalness/roughness maps when GLB exported metallic=1/roughness=0.98
            const enhanced = new THREE.MeshPhysicalMaterial({
              map: rawMat.map,
              normalMap: rawMat.normalMap ?? undefined,
              roughnessMap: hasBrokenDarkPbr ? undefined : (rawMat.roughnessMap ?? undefined),
              metalnessMap: hasBrokenDarkPbr ? undefined : (rawMat.metalnessMap ?? undefined),
              color: '#ffffff',
              metalness: hasBrokenDarkPbr ? Math.min(0.45, car.metalness) : Math.max(car.metalness * 0.75, rawMat.metalness ?? 0.3),
              roughness: hasBrokenDarkPbr ? car.roughness : Math.min(0.32, rawMat.roughness ?? car.roughness),
              clearcoat: car.clearcoat,
              clearcoatRoughness: car.clearcoatRoughness,
              envMapIntensity: 1.55,
            });
            mesh.material = enhanced;
          } else {
            mesh.material = mats.paintMat;
          }
        } else if (hasBrokenDarkPbr && rawMat) {
          // Also rescue non-body meshes (e.g. wheels sharing a broken metallic=1/roughness=0.98 material!)
          const rescued = new THREE.MeshStandardMaterial({
            map: rawMat.map ?? undefined,
            normalMap: rawMat.normalMap ?? undefined,
            color: rawMat.map ? '#ffffff' : '#94a3b8',
            metalness: 0.35,
            roughness: 0.42,
            envMapIntensity: 1.35,
          });
          mesh.material = rescued;
        }
      });

      // Auto-detect -Z facing GLBs (e.g. Three.js official ferrari.glb) from front vs rear wheel Z positions
      const frontWheelSample = namedWheelBuckets.fl[0] ?? namedWheelBuckets.fr[0];
      const rearWheelSample = namedWheelBuckets.rl[0] ?? namedWheelBuckets.rr[0];
      if (frontWheelSample && rearWheelSample) {
        glbScene.updateMatrixWorld(true);
        const fz = new THREE.Box3().setFromObject(frontWheelSample).getCenter(new THREE.Vector3()).z;
        const rz = new THREE.Box3().setFromObject(rearWheelSample).getCenter(new THREE.Vector3()).z;
        if (fz < rz - 0.1) {
          glbScene.rotation.y += Math.PI;
          glbScene.updateMatrixWorld(true);
          _scratchBox.setFromObject(glbScene);
          _scratchBox.getCenter(_scratchCenter);
          glbScene.position.x -= _scratchCenter.x;
          glbScene.position.z -= _scratchCenter.z;
          glbScene.position.y -= _scratchBox.min.y;
          glbScene.updateMatrixWorld(true);
        }
      }

      // Hide procedural body & procedural wheel groups (keep exhaust flames & shadow plane)
      bodyGroup.children.forEach((child) => {
        if (!flameMeshes.includes(child as THREE.Mesh)) {
          child.visible = false;
        }
      });
      bodyGroup.add(glbScene);

      // 3. Wrap FL/FR/RL/RR wheels in neutral pivots (with bounding-box corner fallback heuristic)
      const allFourNamed =
        namedWheelBuckets.fl.length > 0 &&
        namedWheelBuckets.fr.length > 0 &&
        namedWheelBuckets.rl.length > 0 &&
        namedWheelBuckets.rr.length > 0;

      if (!allFourNamed) {
        console.warn(
          `[CarRigBuilder] Non-standard wheel names in ${car.modelPath}; applying bounding-box corner heuristic for FL/FR/RL/RR pivots.`
        );
        _scratchBox.setFromObject(glbScene);
        _scratchBox.getSize(_scratchSize);
        const halfW = _scratchSize.x * 0.42;
        const zF = _scratchSize.z * 0.30;
        const zR = -_scratchSize.z * 0.30;
        const targetCorners: Record<WheelSlotKey, THREE.Vector3> = {
          fl: new THREE.Vector3(halfW, 0.35, zF),
          fr: new THREE.Vector3(-halfW, 0.35, zF),
          rl: new THREE.Vector3(halfW, 0.35, zR),
          rr: new THREE.Vector3(-halfW, 0.35, zR),
        };

        const wheelLike = candidateMeshes.filter((m) => {
          const b = new THREE.Box3().setFromObject(m);
          const s = new THREE.Vector3();
          const c = new THREE.Vector3();
          b.getSize(s);
          b.getCenter(c);
          const lowEnough = c.y < _scratchSize.y * 0.48;
          const wheelSized = s.y > 0.32 && s.y < 0.95 && s.z > 0.32 && s.z < 0.95;
          return lowEnough && wheelSized;
        });

        for (const slotKey of ['fl', 'fr', 'rl', 'rr'] as WheelSlotKey[]) {
          if (namedWheelBuckets[slotKey].length > 0) continue;
          const corner = targetCorners[slotKey];
          let best: THREE.Mesh | null = null;
          let bestDist = 0.85;
          for (const m of wheelLike) {
            const c = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3());
            const d = c.distanceTo(corner);
            if (d < bestDist) {
              bestDist = d;
              best = m;
            }
          }
          if (best) namedWheelBuckets[slotKey].push(best);
        }
      }

      // Replace procedural wheel slots with GLB wheel neutral pivots when found
      for (const slotKey of ['fl', 'fr', 'rl', 'rr'] as WheelSlotKey[]) {
        if (namedWheelBuckets[slotKey].length > 0) {
          rig.wheels[slotKey].pivot.visible = false;
          rig.wheels[slotKey] = wrapWheelMeshesIntoPivot(root, namedWheelBuckets[slotKey]);
        }
      }

      rig.frontWheels = [rig.wheels.fl.pivot, rig.wheels.fr.pivot];
      rig.allWheels = [
        rig.wheels.fl.spinGroup,
        rig.wheels.fr.spinGroup,
        rig.wheels.rl.spinGroup,
        rig.wheels.rr.spinGroup,
      ];
      rig.source = 'glb';

      const glbStats = countVisibleGeometryStats(root);
      emitStatus({
        carId: car.id,
        carLabel: car.label,
        loadSource: 'GLB',
        requestedUrl,
        httpStatus: `HTTP ${response.status} OK (${(arrayBuffer.byteLength / 1024).toFixed(0)} KB)`,
        meshCount: glbStats.meshCount,
        triangleCount: glbStats.triangleCount,
      });
    } catch (err) {
      if (disposed) return;
      const errMsg = err instanceof Error ? err.message : String(err);
      console.warn(`[CarRigBuilder] Failed loading ${requestedUrl}: ${errMsg} — using FALLBACK_BOX.`);
      emitStatus({
        ...rig.loadStatus,
        loadSource: 'FALLBACK_BOX',
        httpStatus: `ERR: ${errMsg}`,
      });
    }
  })();

  return rig;
}
