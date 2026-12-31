import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CarConfig, ExhaustFlameConfig, LiveryConfig } from '../types/game';
import { getLiveryTexture } from './liveryTexture';

export interface CarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontWheels: THREE.Object3D[];
  allWheels: THREE.Object3D[];
  flameMeshes: THREE.Mesh[];
  brakeLightMat: THREE.MeshStandardMaterial;
  setExhaustIntensity: (intensity: number, time: number) => void;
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
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 88);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 46px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 52);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a stylized, distinct 3D procedural car rig matching the car's silhouette,
 * equipped livery, and exhaust flame style. Automatically checks if a user dropped
 * a custom `.glb` model in `public/models/cars/<id>.glb` and swaps it in seamlessly.
 */
export function buildCarRig(
  car: CarConfig,
  livery: LiveryConfig,
  flame: ExhaustFlameConfig,
  plateText = 'KGF-0000'
): CarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const bodyTex = getLiveryTexture(livery, car.defaultColor);
  const paintMat = new THREE.MeshStandardMaterial({
    map: bodyTex,
    metalness: livery.metalness,
    roughness: livery.roughness,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: '#111827',
    metalness: 0.4,
    roughness: 0.6,
  });

  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    metalness: 0.9,
    roughness: 0.1,
    transparent: true,
    opacity: 0.85,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: livery.accentColor || car.accentColor,
    metalness: 0.6,
    roughness: 0.25,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fef9c3',
    emissive: '#fef08a',
    emissiveIntensity: 2.2,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#dc2626',
    emissiveIntensity: 1.6,
  });

  // Silhouette dimensional tuning
  const isHyper = car.silhouette === 'hypercar';
  const isTrack = car.silhouette === 'track-aero';
  const is86 = car.silhouette === 'touge-86';
  const isMuscle = car.silhouette === 'muscle-wide';
  const isMid = car.silhouette === 'mr2-mid';

  const bodyWidth = isHyper || isMuscle ? 2.18 : 1.98;
  const bodyLength = isHyper ? 4.72 : is86 ? 4.25 : 4.48;
  const bodyHeight = isHyper ? 0.56 : is86 ? 0.68 : 0.62;
  const cabinLength = isMid || isHyper ? 1.85 : is86 ? 2.25 : 2.05;
  const cabinZ = isMid || isHyper ? -0.1 : -0.22;

  // Lower chassis
  const lowerGeo = new THREE.BoxGeometry(bodyWidth, bodyHeight, bodyLength);
  const lowerMesh = new THREE.Mesh(lowerGeo, paintMat);
  lowerMesh.position.set(0, 0.58, 0);
  lowerMesh.castShadow = true;
  lowerMesh.receiveShadow = true;
  bodyGroup.add(lowerMesh);

  // Sloped front hood nose
  const hoodGeo = new THREE.BoxGeometry(bodyWidth * 0.94, bodyHeight * 0.52, bodyLength * 0.32);
  const hoodMesh = new THREE.Mesh(hoodGeo, paintMat);
  hoodMesh.position.set(0, 0.72, bodyLength * 0.28);
  hoodMesh.rotation.x = isHyper ? 0.16 : 0.09;
  hoodMesh.castShadow = true;
  bodyGroup.add(hoodMesh);

  // Cabin greenhouse
  const cabinGeo = new THREE.BoxGeometry(bodyWidth * 0.78, isHyper ? 0.46 : 0.56, cabinLength);
  const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
  cabinMesh.position.set(0, 1.05, cabinZ);
  cabinMesh.castShadow = true;
  bodyGroup.add(cabinMesh);

  // Roof cap
  const roofGeo = new THREE.BoxGeometry(bodyWidth * 0.74, 0.09, cabinLength * 0.74);
  const roofMesh = new THREE.Mesh(roofGeo, paintMat);
  roofMesh.position.set(0, isHyper ? 1.3 : 1.35, cabinZ - 0.05);
  bodyGroup.add(roofMesh);

  // Side skirts & front splitter & rear diffuser
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth + 0.12, 0.1, 0.45), darkTrimMat);
  splitter.position.set(0, 0.28, bodyLength * 0.46);
  bodyGroup.add(splitter);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth * 0.96, 0.22, 0.35), darkTrimMat);
  diffuser.position.set(0, 0.34, -bodyLength * 0.47);
  bodyGroup.add(diffuser);

  // Rear Wing / Spoiler
  if (!is86) {
    const wingHeight = isTrack || isHyper ? 1.24 : 1.02;
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth * 1.04, 0.08, 0.34), isTrack ? accentMat : darkTrimMat);
    wingBlade.position.set(0, wingHeight, -bodyLength * 0.44);
    wingBlade.rotation.x = 0.08;
    bodyGroup.add(wingBlade);

    for (const sx of [-0.55, 0.55]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, wingHeight - 0.85, 0.22), darkTrimMat);
      strut.position.set(sx, (wingHeight + 0.85) * 0.5, -bodyLength * 0.43);
      bodyGroup.add(strut);
    }
  } else {
    // Classic AE86 ducktail + pop-up headlight housings
    const ducktail = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth * 0.92, 0.14, 0.22), darkTrimMat);
    ducktail.position.set(0, 0.94, -bodyLength * 0.47);
    bodyGroup.add(ducktail);

    for (const sx of [-0.62, 0.62]) {
      const popup = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.28), darkTrimMat);
      popup.position.set(sx, 0.9, bodyLength * 0.44);
      bodyGroup.add(popup);
    }
  }

  // Wide fender flares for wide/track/hyper silhouettes
  if (isMuscle || isTrack || isHyper) {
    for (const sx of [-1, 1]) {
      for (const sz of [1.32, -1.32]) {
        const flare = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.92), paintMat);
        flare.position.set(sx * (bodyWidth * 0.5 + 0.04), 0.52, sz);
        bodyGroup.add(flare);
      }
    }
  }

  // Headlights
  for (const sx of [-0.64, 0.64]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.08), headlightMat);
    hl.position.set(sx, is86 ? 0.88 : 0.66, bodyLength * 0.5 + 0.01);
    bodyGroup.add(hl);
  }

  // Tail lights
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth * 0.86, 0.14, 0.08), brakeLightMat);
  tailBar.position.set(0, 0.7, -bodyLength * 0.5 - 0.01);
  bodyGroup.add(tailBar);

  // Rear License Plate
  const plateTex = makePlateTexture(plateText);
  const plateMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.56, 0.21),
    new THREE.MeshBasicMaterial({ map: plateTex })
  );
  plateMesh.position.set(0, 0.48, -bodyLength * 0.5 - 0.02);
  plateMesh.rotation.y = Math.PI;
  bodyGroup.add(plateMesh);

  // Wheels
  const tireMat = new THREE.MeshStandardMaterial({ color: '#0b0c10', roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: accentMat.color,
    metalness: 0.85,
    roughness: 0.2,
  });

  const frontWheels: THREE.Object3D[] = [];
  const allWheels: THREE.Object3D[] = [];
  const wheelZFront = bodyLength * 0.31;
  const wheelZRear = -bodyLength * 0.31;
  const wheelX = bodyWidth * 0.5 + 0.02;

  const wheelPositions: Array<[number, number, boolean]> = [
    [-wheelX, wheelZFront, true],
    [wheelX, wheelZFront, true],
    [-wheelX, wheelZRear, false],
    [wheelX, wheelZRear, false],
  ];

  for (const [wx, wz, isFront] of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, 0.38, wz);

    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.3, 18), tireMat);
    tire.rotation.z = Math.PI / 2;
    spinGroup.add(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.32, 10), rimMat);
    rim.rotation.z = Math.PI / 2;
    spinGroup.add(rim);

    pivot.add(spinGroup);
    root.add(pivot);
    allWheels.push(spinGroup);
    if (isFront) frontWheels.push(pivot);
  }

  // Dual Exhaust Pipes & Flame Cones
  const flameMeshes: THREE.Mesh[] = [];
  const outerFlameMat = new THREE.MeshBasicMaterial({
    color: flame.outerColor,
    transparent: true,
    opacity: 0.88,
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
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.25, 10), darkTrimMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.32, -bodyLength * 0.5 - 0.04);
    bodyGroup.add(pipe);

    const outerCone = new THREE.Mesh(new THREE.ConeGeometry(0.14 * flame.scale, 1.35 * flame.scale, 10), outerFlameMat);
    outerCone.rotation.x = -Math.PI / 2;
    outerCone.position.set(ex, 0.32, -bodyLength * 0.5 - 0.72 * flame.scale);
    outerCone.visible = false;
    bodyGroup.add(outerCone);
    flameMeshes.push(outerCone);

    const innerCone = new THREE.Mesh(new THREE.ConeGeometry(0.075 * flame.scale, 0.85 * flame.scale, 8), innerFlameMat);
    innerCone.rotation.x = -Math.PI / 2;
    innerCone.position.set(ex, 0.32, -bodyLength * 0.5 - 0.48 * flame.scale);
    innerCone.visible = false;
    bodyGroup.add(innerCone);
    flameMeshes.push(innerCone);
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
        () => {
          // Keep procedural fallback on error
        }
      );
    });
  }

  const setExhaustIntensity = (intensity: number, time: number) => {
    const active = intensity > 0.05;
    for (let i = 0; i < flameMeshes.length; i++) {
      const m = flameMeshes[i];
      m.visible = active;
      if (active) {
        const flicker = 0.82 + Math.sin(time * 48 + i * 2.1) * 0.25;
        m.scale.set(
          0.7 + intensity * 0.45,
          Math.max(0.25, intensity * flicker * 1.25),
          0.7 + intensity * 0.45
        );
      }
    }
  };

  const dispose = () => {
    plateTex.dispose();
    paintMat.dispose();
    darkTrimMat.dispose();
    glassMat.dispose();
    accentMat.dispose();
    headlightMat.dispose();
    brakeLightMat.dispose();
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
    setExhaustIntensity,
    dispose,
  };
}
