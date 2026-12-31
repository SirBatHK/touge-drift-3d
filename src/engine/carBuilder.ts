import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CarConfig, ExhaustFlameConfig, LiveryConfig } from '../types/game';
import { getLiveryTexture } from './liveryTexture';
import { getCarFlakeNormalMap } from './pbrTextures';

export interface CarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontWheels: THREE.Object3D[];
  allWheels: THREE.Object3D[];
  flameMeshes: THREE.Mesh[];
  brakeLightMat: THREE.MeshStandardMaterial;
  headlightSpot: THREE.SpotLight | null;
  setExhaustIntensity: (intensity: number, time: number) => void;
  setBraking: (braking: boolean) => void;
  dispose: () => void;
}

const gltfLoader = new GLTFLoader();
let availableGlbPromise: Promise<Set<string>> | null = null;

function getAvailableGlbs(): Promise<Set<string>> {
  if (!availableGlbPromise) {
    availableGlbPromise = fetch('./models/cars/manifest.json')
      .then((res) => (res.ok ? res.json() : { available: [] }))
      .then((data: { available?: string[] }) => new Set(Array.isArray(data.available) ? data.available : []))
      .catch(() => new Set<string>());
  }
  return availableGlbPromise;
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
  ctx.font = 'bold 44px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 52);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let cachedShadowTex: THREE.CanvasTexture | null = null;
function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTex) return cachedShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 128, 12, 64, 128, 118);
  grad.addColorStop(0, 'rgba(0,0,0,0.78)');
  grad.addColorStop(0.58, 'rgba(0,0,0,0.48)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);
  cachedShadowTex = new THREE.CanvasTexture(c);
  return cachedShadowTex;
}

/**
 * Builds a sleek, realistic low-poly 3D JDM / sports car with:
 * - MeshPhysicalMaterial automotive clearcoat paint + metallic flake normal map
 * - High-gloss reflective translucent glass with modeled interior seats
 * - Multi-part taillight clusters, dual mirror-chrome exhausts & soft contact shadow
 */
export function buildCarRig(
  car: CarConfig,
  livery: LiveryConfig,
  flame: ExhaustFlameConfig,
  plateText = 'KGF-0000',
  withHeadlights = false
): CarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const bodyTex = getLiveryTexture(livery, car.defaultColor);
  const flakeNormal = getCarFlakeNormalMap();
  const isMatte = livery.roughness > 0.7;

  const paintMat = new THREE.MeshPhysicalMaterial({
    map: bodyTex,
    normalMap: flakeNormal,
    normalScale: new THREE.Vector2(0.18, 0.18),
    metalness: isMatte ? 0.18 : Math.max(0.52, livery.metalness),
    roughness: isMatte ? 0.75 : Math.min(0.26, livery.roughness),
    clearcoat: isMatte ? 0.12 : 1.0,
    clearcoatRoughness: isMatte ? 0.55 : 0.06,
    reflectivity: 1.0,
    envMapIntensity: 1.9,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: '#1b1d24',
    metalness: 0.4,
    roughness: 0.52,
    envMapIntensity: 1.1,
  });

  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: '#f1f5f9',
    metalness: 0.96,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 2.2,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#1e293b',
    metalness: 0.18,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    reflectivity: 1.0,
    transparent: true,
    opacity: 0.62,
    envMapIntensity: 2.4,
  });

  const interiorMat = new THREE.MeshStandardMaterial({
    color: '#1e222b',
    roughness: 0.85,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: livery.accentColor || car.accentColor,
    metalness: 0.5,
    roughness: 0.25,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fffbeb',
    emissive: '#fef08a',
    emissiveIntensity: 2.0,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: '#dc2626',
    emissive: '#b91c1c',
    emissiveIntensity: 1.25,
  });

  const amberLightMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#d97706',
    emissiveIntensity: 0.85,
  });

  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    emissive: '#cbd5e1',
    emissiveIntensity: 0.4,
  });

  // Proportions per silhouette
  const isHyper = car.silhouette === 'hypercar';
  const isTrack = car.silhouette === 'track-aero';
  const is86 = car.silhouette === 'touge-86';
  const isMuscle = car.silhouette === 'muscle-wide';
  const isMid = car.silhouette === 'mr2-mid';

  const W = isHyper || isMuscle ? 2.12 : 1.94;
  const L = isHyper ? 4.65 : is86 ? 4.24 : 4.44;
  const halfL = L * 0.5;

  // Ground contact shadow plane
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 1.48, L * 1.26),
    new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.04;
  root.add(shadowPlane);

  // Sculpted side profile for lower body (extruded across width W, then centered)
  const lowerShape = new THREE.Shape();
  lowerShape.moveTo(-halfL, 0.24);
  lowerShape.lineTo(halfL, 0.24); // underbody
  lowerShape.lineTo(halfL + 0.06, 0.54); // front bumper nose
  lowerShape.lineTo(halfL - 0.12, 0.72); // hood front edge
  lowerShape.lineTo(halfL * 0.34, 0.84); // base of windshield
  lowerShape.lineTo(-halfL * 0.48, 0.88); // rear decklid start
  lowerShape.lineTo(-halfL + 0.02, 0.82); // trunk lip
  lowerShape.lineTo(-halfL - 0.04, 0.52); // rear bumper
  lowerShape.closePath();

  const lowerGeo = new THREE.ExtrudeGeometry(lowerShape, {
    depth: W - 0.16,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.08,
    bevelThickness: 0.08,
  });
  // Extrude is in XY (X = z-length, Z = width); rotate so length runs along +Z (front)
  lowerGeo.translate(0, 0, -(W - 0.16) * 0.5);
  lowerGeo.rotateY(-Math.PI / 2);
  const lowerMesh = new THREE.Mesh(lowerGeo, paintMat);
  bodyGroup.add(lowerMesh);

  // Sculpted greenhouse cabin (tapered narrower than lower body!)
  const cabW = W * 0.76;
  const cabFront = isMid || isHyper ? halfL * 0.36 : halfL * 0.3;
  const cabRoofFront = isMid || isHyper ? halfL * 0.06 : halfL * 0.04;
  const cabRoofRear = is86 ? -halfL * 0.58 : -halfL * 0.44;
  const cabRear = is86 ? -halfL * 0.92 : -halfL * 0.78;
  const roofH = isHyper ? 1.24 : 1.38;

  // Greenhouse glass core
  const glassShape = new THREE.Shape();
  glassShape.moveTo(cabRear, 0.83);
  glassShape.lineTo(cabFront, 0.81);
  glassShape.lineTo(cabRoofFront, roofH - 0.04);
  glassShape.lineTo(cabRoofRear, roofH - 0.03);
  glassShape.closePath();
  const glassGeo = new THREE.ExtrudeGeometry(glassShape, {
    depth: cabW - 0.14,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.04,
    bevelThickness: 0.04,
  });
  glassGeo.translate(0, 0, -(cabW - 0.14) * 0.5);
  glassGeo.rotateY(-Math.PI / 2);
  bodyGroup.add(new THREE.Mesh(glassGeo, glassMat));

  // Painted Roof Cap & A/C-pillars framing the translucent glass
  const roofLen = cabRoofFront - cabRoofRear;
  const roofCenterZ = (cabRoofFront + cabRoofRear) * 0.5;
  const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(cabW * 0.96, 0.07, roofLen + 0.08), paintMat);
  roofMesh.position.set(0, roofH, roofCenterZ);
  bodyGroup.add(roofMesh);

  // Left & Right C-Pillars & A-Pillars hugging the sloped greenhouse cleanly
  for (const sx of [-1, 1]) {
    const px = sx * (cabW * 0.45);
    const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.56, 0.11), paintMat);
    cPillar.position.set(px, 1.09, (cabRoofRear + cabRear) * 0.5);
    cPillar.rotation.x = is86 ? -0.62 : -0.52;
    bodyGroup.add(cPillar);

    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.54, 0.09), paintMat);
    aPillar.position.set(px, 1.08, (cabRoofFront + cabFront) * 0.5);
    aPillar.rotation.x = 0.56;
    bodyGroup.add(aPillar);

    // Side mirrors
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.16), paintMat);
    mirror.position.set(sx * (W * 0.5 + 0.08), 0.94, cabFront - 0.18);
    bodyGroup.add(mirror);
  }

  // Modeled Interior Seats & Headrests (visible through translucent rear glass!)
  for (const sx of [-0.36, 0.36]) {
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.12), interiorMat);
    backrest.position.set(sx, 0.94, -0.25);
    backrest.rotation.x = -0.18;
    bodyGroup.add(backrest);

    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.1), interiorMat);
    headrest.position.set(sx, 1.22, -0.32);
    bodyGroup.add(headrest);
  }
  const dash = new THREE.Mesh(new THREE.BoxGeometry(cabW * 0.85, 0.18, 0.38), interiorMat);
  dash.position.set(0, 0.86, cabFront - 0.35);
  bodyGroup.add(dash);

  // Subtle roof antenna
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.42, 6), trimMat);
  antenna.position.set(W * 0.44, 1.02, -halfL * 0.72);
  antenna.rotation.x = -0.22;
  bodyGroup.add(antenna);

  // Front Bumper Lip & Grille + Rear Bumper Trim Strip
  const frontLip = new THREE.Mesh(new THREE.BoxGeometry(W + 0.04, 0.12, 0.24), trimMat);
  frontLip.position.set(0, 0.26, halfL + 0.05);
  bodyGroup.add(frontLip);

  const rearTrim = new THREE.Mesh(new THREE.BoxGeometry(W + 0.04, 0.14, 0.14), trimMat);
  rearTrim.position.set(0, 0.35, -halfL - 0.11);
  bodyGroup.add(rearTrim);

  // Side skirts
  for (const sx of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, L * 0.54), trimMat);
    skirt.position.set(sx * (W * 0.5 + 0.02), 0.26, 0);
    bodyGroup.add(skirt);
  }

  // Rear Wing / Spoiler
  if (isTrack || isHyper || car.tier === 'sports' || car.tier === 'supercar') {
    const wingY = isTrack || isHyper ? 1.22 : 1.06;
    const wingBlade = new THREE.Mesh(
      new THREE.BoxGeometry(W * 0.98, 0.06, 0.28),
      isTrack ? accentMat : trimMat
    );
    wingBlade.position.set(0, wingY, -halfL + 0.14);
    wingBlade.rotation.x = 0.08;
    bodyGroup.add(wingBlade);

    for (const sx of [-0.52, 0.52]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, wingY - 0.82, 0.18), trimMat);
      strut.position.set(sx, (wingY + 0.82) * 0.5, -halfL + 0.16);
      bodyGroup.add(strut);
    }
  } else {
    // Classic subtle lip spoiler
    const lip = new THREE.Mesh(new THREE.BoxGeometry(W * 0.88, 0.07, 0.16), trimMat);
    lip.position.set(0, 0.87, -halfL + 0.06);
    bodyGroup.add(lip);
  }

  // Headlights
  for (const sx of [-0.62, 0.62]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.08), headlightMat);
    hl.position.set(sx, 0.6, halfL + 0.1);
    bodyGroup.add(hl);
  }

  // Detailed Multi-Part Rear Taillight Cluster (cleanly proud of rear bevel!)
  const rearHousing = new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, 0.22, 0.06), trimMat);
  rearHousing.position.set(0, 0.64, -halfL - 0.11);
  bodyGroup.add(rearHousing);

  for (const sx of [-1, 1]) {
    const outerBrake = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.15, 0.06), brakeLightMat);
    outerBrake.position.set(sx * (W * 0.32), 0.65, -halfL - 0.125);
    bodyGroup.add(outerBrake);

    const amberInd = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.06), amberLightMat);
    amberInd.position.set(sx * (W * 0.42), 0.71, -halfL - 0.13);
    bodyGroup.add(amberInd);

    const revLamp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 0.06), reverseLightMat);
    revLamp.position.set(sx * 0.36, 0.59, -halfL - 0.13);
    bodyGroup.add(revLamp);
  }

  // Readable Rear License Plate
  const plateTex = makePlateTexture(plateText);
  const plateMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.5, 0.2),
    new THREE.MeshBasicMaterial({ map: plateTex })
  );
  plateMesh.position.set(0, 0.58, -halfL - 0.15);
  plateMesh.rotation.y = Math.PI;
  bodyGroup.add(plateMesh);

  // Wheels (realistic alloy rims + brake disc hint + tucked into wheel well)
  const tireMat = new THREE.MeshStandardMaterial({ color: '#14161b', roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    metalness: 0.85,
    roughness: 0.22,
    envMapIntensity: 1.4,
  });

  const frontWheels: THREE.Object3D[] = [];
  const allWheels: THREE.Object3D[] = [];
  const wheelZFront = halfL * 0.62;
  const wheelZRear = -halfL * 0.6;
  const wheelX = W * 0.48;

  const wheelPositions: Array<[number, number, boolean]> = [
    [-wheelX, wheelZFront, true],
    [wheelX, wheelZFront, true],
    [-wheelX, wheelZRear, false],
    [wheelX, wheelZRear, false],
  ];

  for (const [wx, wz, isFront] of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, 0.36, wz);

    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.28, 20), tireMat);
    tire.rotation.z = Math.PI / 2;
    spinGroup.add(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.3, 10), rimMat);
    rim.rotation.z = Math.PI / 2;
    spinGroup.add(rim);

    // Wheel spokes cross
    const spoke1 = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.42, 0.06), trimMat);
    const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.06, 0.42), trimMat);
    spinGroup.add(spoke1, spoke2);

    pivot.add(spinGroup);
    root.add(pivot);
    allWheels.push(spinGroup);
    if (isFront) frontWheels.push(pivot);
  }

  // Dual Chrome Exhaust Tips & Dynamic Exhaust Flame Cones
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

  for (const ex of [-0.46, 0.46]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.24, 12), chromeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.26, -halfL - 0.05);
    bodyGroup.add(pipe);

    const outerCone = new THREE.Mesh(new THREE.ConeGeometry(0.12 * flame.scale, 1.25 * flame.scale, 10), outerFlameMat);
    outerCone.rotation.x = -Math.PI / 2;
    outerCone.position.set(ex, 0.26, -halfL - 0.68 * flame.scale);
    outerCone.visible = false;
    bodyGroup.add(outerCone);
    flameMeshes.push(outerCone);

    const innerCone = new THREE.Mesh(new THREE.ConeGeometry(0.065 * flame.scale, 0.78 * flame.scale, 8), innerFlameMat);
    innerCone.rotation.x = -Math.PI / 2;
    innerCone.position.set(ex, 0.26, -halfL - 0.45 * flame.scale);
    innerCone.visible = false;
    bodyGroup.add(innerCone);
    flameMeshes.push(innerCone);
  }

  // Optional Night Headlight SpotLight illuminating asphalt ahead
  let headlightSpot: THREE.SpotLight | null = null;
  if (withHeadlights) {
    headlightSpot = new THREE.SpotLight('#fff7dc', 45, 75, Math.PI * 0.28, 0.55, 1.3);
    headlightSpot.position.set(0, 1.1, halfL * 0.7);
    const target = new THREE.Object3D();
    target.position.set(0, 0.1, halfL + 28);
    root.add(target);
    headlightSpot.target = target;
    root.add(headlightSpot);
  }

  // Optional custom GLB override hook: only fetches if listed in public/models/cars/manifest.json
  if (car.glbPath) {
    getAvailableGlbs().then((avail) => {
      if (!avail.has(car.id)) return;
      gltfLoader.load(
        car.glbPath!,
        (gltf) => {
          const custom = gltf.scene;
          const box = new THREE.Box3().setFromObject(custom);
          const size = new THREE.Vector3();
          box.getSize(size);
          const scale = 4.4 / Math.max(size.x, size.z, 0.01);
          custom.scale.setScalar(scale);
          bodyGroup.children.forEach((child) => {
            if (!flameMeshes.includes(child as THREE.Mesh)) {
              child.visible = false;
            }
          });
          bodyGroup.add(custom);
        },
        undefined,
        () => {}
      );
    });
  }

  const setExhaustIntensity = (intensity: number, time: number) => {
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
  };

  const setBraking = (braking: boolean) => {
    brakeLightMat.emissiveIntensity = braking ? 3.2 : 1.25;
  };

  const dispose = () => {
    plateTex.dispose();
    paintMat.dispose();
    trimMat.dispose();
    chromeMat.dispose();
    glassMat.dispose();
    interiorMat.dispose();
    accentMat.dispose();
    headlightMat.dispose();
    brakeLightMat.dispose();
    amberLightMat.dispose();
    reverseLightMat.dispose();
    tireMat.dispose();
    rimMat.dispose();
    outerFlameMat.dispose();
    innerFlameMat.dispose();
  };

  return {
    root,
    bodyGroup,
    frontWheels,
    allWheels,
    flameMeshes,
    brakeLightMat,
    headlightSpot,
    setExhaustIntensity,
    setBraking,
    dispose,
  };
}
