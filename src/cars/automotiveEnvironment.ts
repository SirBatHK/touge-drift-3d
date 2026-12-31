import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { CLASSIC_ASSETS } from 'virtual:classic-assets';
import { resolvePublicAssetUrl } from '../data/cars';

// Singleton RGBELoader instance — never instantiated inside any render loop
let sharedRgbeLoader: RGBELoader | null = null;
function getSharedRgbeLoader(): RGBELoader {
  if (!sharedRgbeLoader) {
    sharedRgbeLoader = new RGBELoader();
  }
  return sharedRgbeLoader;
}

export interface AutomotiveEnvironmentHandle {
  /** Initial synchronous fallback environment texture (RoomEnvironment via PMREM) */
  texture: THREE.Texture;
  /** Disposes the active PMREM environment texture safely */
  dispose: () => void;
}

/**
 * Configures a Three.js WebGLRenderer for realistic automotive PBR rendering:
 * - SRGBColorSpace output
 * - ACESFilmicToneMapping with exposure 1.05
 * - PCFSoftShadowMap enabled
 */
export function configureAutomotiveRenderer(renderer: THREE.WebGLRenderer, exposure = 1.05): void {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Keeps MeshPhysicalMaterial glass transmission crisp while reducing transmission pass fill cost by 16x
  renderer.transmissionResolutionScale = 0.25;
}

/**
 * Creates the scene's PMREM environment reflection map ONCE during initialization
 * (never inside requestAnimationFrame).
 * - Immediately binds Three.js built-in RoomEnvironment via PMREMGenerator.
 * - If `public/env/track.hdr` is present, asynchronously loads it via RGBELoader,
 *   pre-filters it through PMREMGenerator once, swaps `scene.environment`, and disposes
 *   the previous fallback texture cleanly.
 */
export function setupAutomotiveEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene
): AutomotiveEnvironmentHandle {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const roomEnv = new RoomEnvironment();
  let activeRT: THREE.WebGLRenderTarget | null = pmrem.fromScene(roomEnv, 0.04);
  roomEnv.dispose();

  scene.environment = activeRT.texture;
  let disposed = false;

  if (CLASSIC_ASSETS.hasTrackHdr) {
    const hdrUrl = resolvePublicAssetUrl('/env/track.hdr');
    getSharedRgbeLoader().load(
      hdrUrl,
      (hdrTex) => {
        if (disposed) {
          hdrTex.dispose();
          return;
        }
        hdrTex.mapping = THREE.EquirectangularReflectionMapping;
        const envPmrem = new THREE.PMREMGenerator(renderer);
        envPmrem.compileEquirectangularShader();
        const nextRT = envPmrem.fromEquirectangular(hdrTex);
        hdrTex.dispose();
        envPmrem.dispose();

        const prevRT = activeRT;
        activeRT = nextRT;
        scene.environment = nextRT.texture;
        prevRT?.dispose();
      },
      undefined,
      (err) => {
        console.warn('[AutomotiveEnv] Failed to load /env/track.hdr; keeping RoomEnvironment fallback.', err);
      }
    );
  }

  pmrem.dispose();

  return {
    get texture() {
      return activeRT ? activeRT.texture : (scene.environment as THREE.Texture);
    },
    dispose() {
      disposed = true;
      if (activeRT) {
        if (scene.environment === activeRT.texture) {
          scene.environment = null;
        }
        activeRT.dispose();
        activeRT = null;
      }
    },
  };
}
