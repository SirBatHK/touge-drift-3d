import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CLASSIC_ASSETS } from 'virtual:classic-assets';
import { CLASSIC_CARS, resolvePublicAssetUrl } from '../data/cars';

export interface WheelInspectionEntry {
  slot: 'FL' | 'FR' | 'RL' | 'RR' | 'UNKNOWN';
  meshName: string;
  localPivotCenter: [number, number, number];
}

export interface GlbInspectionReport {
  carId: string;
  label: string;
  modelPath: string;
  status: 'loaded' | 'missing' | 'error';
  meshNames: string[];
  materialNames: string[];
  dimensions: [number, number, number] | null;
  forwardAxis: '+Z/-Z' | '+X/-X' | 'unknown';
  wheels: WheelInspectionEntry[];
  warning?: string;
}

// Shared singleton loader instances (never created inside render loops)
let sharedGltfLoader: GLTFLoader | null = null;
let sharedDracoLoader: DRACOLoader | null = null;

export function getSharedGltfLoader(): GLTFLoader {
  if (!sharedGltfLoader) {
    sharedDracoLoader = new DRACOLoader();
    // Standard Three.js Draco decoder CDN fallback (also supports local public/draco/ if copied)
    sharedDracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
    sharedDracoLoader.setDecoderConfig({ type: 'js' });

    sharedGltfLoader = new GLTFLoader();
    sharedGltfLoader.setDRACOLoader(sharedDracoLoader);
  }
  return sharedGltfLoader;
}

export function isModelFileAvailable(modelPath: string): boolean {
  const filename = modelPath.split('/').pop()?.toLowerCase() ?? '';
  return CLASSIC_ASSETS.glbFiles.some((f) => f.toLowerCase() === filename);
}

function classifyWheelSlot(name: string): WheelInspectionEntry['slot'] | null {
  const n = name.toLowerCase();
  const looksLikeWheel = /wheel|tyre|tire|rim|hub/.test(n);
  if (!looksLikeWheel) return null;

  const isFront = /front|fl|fr|_f\b|\bf_|f_l|f_r|fwd/.test(n);
  const isRear = /rear|back|rl|rr|_r\b|\br_|r_l|r_r|bwd/.test(n);
  const isLeft = /left|fl|rl|_l\b|\bl_|_lh|lhs/.test(n);
  const isRight = /right|fr|rr|_r\b|\br_|_rh|rhs/.test(n);

  if (/(\b|_)fl(\b|_)|front.?left|left.?front/.test(n) || (isFront && isLeft)) return 'FL';
  if (/(\b|_)fr(\b|_)|front.?right|right.?front/.test(n) || (isFront && isRight)) return 'FR';
  if (/(\b|_)rl(\b|_)|rear.?left|back.?left|left.?rear/.test(n) || (isRear && isLeft)) return 'RL';
  if (/(\b|_)rr(\b|_)|rear.?right|back.?right|right.?rear/.test(n) || (isRear && isRight)) return 'RR';
  return 'UNKNOWN';
}

/**
 * Dev-only GLB inspector helper.
 * Loads each available file in `public/models/` using the shared GLTFLoader + DRACOLoader
 * and logs mesh names, material names, bounding box dimensions, forward axis, and wheel pivots.
 * Logs a clear warning for any missing GLB without crashing the app.
 */
export async function inspectClassicCarGlbs(): Promise<GlbInspectionReport[]> {
  const loader = getSharedGltfLoader();
  const reports: GlbInspectionReport[] = [];

  console.group('[GLB Inspector] Probing public/models/ for 4 classic cars');
  for (const car of CLASSIC_CARS) {
    const relUrl = resolvePublicAssetUrl(car.modelPath);
    const url = typeof window !== 'undefined' ? new URL(relUrl, window.location.href).href : relUrl;
    try {
      const headRes = await fetch(url, { method: 'HEAD' });
      if (!headRes.ok) {
        const warning = `[GLB Inspector] Missing GLB for ${car.label}: ${url} returned HTTP ${headRes.status} ${headRes.statusText}. Falling back to procedural box silhouette.`;
        console.warn(warning);
        reports.push({
          carId: car.id,
          label: car.label,
          modelPath: car.modelPath,
          status: 'missing',
          meshNames: [],
          materialNames: [],
          dimensions: null,
          forwardAxis: 'unknown',
          wheels: [],
          warning,
        });
        continue;
      }

      const gltf = await loader.loadAsync(url);
      const root = gltf.scene;
      root.updateMatrixWorld(true);

      const meshNames: string[] = [];
      const materialNameSet = new Set<string>();
      const wheels: WheelInspectionEntry[] = [];
      const tmpBox = new THREE.Box3();
      const tmpCenter = new THREE.Vector3();

      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          meshNames.push(mesh.name || '(unnamed_mesh)');
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (m) materialNameSet.add(m.name || m.type);
          }
          const slot = classifyWheelSlot(mesh.name || mesh.parent?.name || '');
          if (slot) {
            tmpBox.setFromObject(mesh);
            tmpBox.getCenter(tmpCenter);
            root.worldToLocal(tmpCenter);
            wheels.push({
              slot,
              meshName: mesh.name || '(unnamed_wheel)',
              localPivotCenter: [
                Number(tmpCenter.x.toFixed(3)),
                Number(tmpCenter.y.toFixed(3)),
                Number(tmpCenter.z.toFixed(3)),
              ],
            });
          }
        }
      });

      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      box.getSize(size);
      const forwardAxis: GlbInspectionReport['forwardAxis'] =
        size.z >= size.x ? '+Z/-Z' : '+X/-X';

      const report: GlbInspectionReport = {
        carId: car.id,
        label: car.label,
        modelPath: car.modelPath,
        status: 'loaded',
        meshNames,
        materialNames: Array.from(materialNameSet),
        dimensions: [
          Number(size.x.toFixed(3)),
          Number(size.y.toFixed(3)),
          Number(size.z.toFixed(3)),
        ],
        forwardAxis,
        wheels,
      };
      reports.push(report);

      console.info(`[GLB Inspector] ${car.label} (${car.modelPath}):`, {
        dimensionsMeters: report.dimensions,
        forwardAxis: report.forwardAxis,
        meshCount: meshNames.length,
        meshNames,
        materialNames: report.materialNames,
        detectedWheels: wheels,
      });

      // Dispose temporary inspection clone resources immediately
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => mat?.dispose());
        }
      });
    } catch (err) {
      const warning = `[GLB Inspector] Failed to load ${car.modelPath}: ${
        err instanceof Error ? err.message : String(err)
      }`;
      console.warn(warning);
      reports.push({
        carId: car.id,
        label: car.label,
        modelPath: car.modelPath,
        status: 'error',
        meshNames: [],
        materialNames: [],
        dimensions: null,
        forwardAxis: 'unknown',
        wheels: [],
        warning,
      });
    }
  }
  console.groupEnd();
  return reports;
}

/** Registers window.__inspectClassicCarGlbs() in dev or when ?inspectGlb=1 is set */
export function registerDevGlbInspector(): void {
  if (typeof window === 'undefined') return;
  const w = window as unknown as {
    __inspectClassicCarGlbs?: typeof inspectClassicCarGlbs;
  };
  w.__inspectClassicCarGlbs = inspectClassicCarGlbs;

  const params = new URLSearchParams(window.location.search);
  if (import.meta.env.DEV || params.has('inspectGlb')) {
    void inspectClassicCarGlbs();
  }
}
