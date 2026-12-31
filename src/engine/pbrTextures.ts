import * as THREE from 'three';

export interface RoadPbrMaps {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  dispose: () => void;
}

/** Deterministic fast hash for procedural stone/asphalt grain */
function hash2d(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/** Converts a grayscale height buffer [0..1] into a tangent-space RGB Normal Map canvas */
function heightToNormalCanvas(heights: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heights[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = sample(x - 1, y);
      const hR = sample(x + 1, y);
      const hD = sample(x, y - 1);
      const hU = sample(x, y + 1);

      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * Generates full 3-channel PBR road maps (Albedo + Normal + Roughness):
 * - Weathered dark aggregate asphalt with fine mineral grain & tar joints
 * - Smooth polished wheel-path grooves with lower roughness (0.24..0.38) for real sun/moon/headlight reflections!
 * - Raised rumble-curb bumps in the normal map + crisp double white centerlines
 */
export function createRoadPbrMaps(
  roadHex: string,
  kerbA: string,
  kerbB: string,
  wet = false
): RoadPbrMaps {
  const size = 512;

  // 1. Albedo Canvas (darker saturated wet asphalt when raining)
  const albedoC = document.createElement('canvas');
  albedoC.width = size;
  albedoC.height = size;
  const ctx = albedoC.getContext('2d')!;

  ctx.fillStyle = wet ? '#242933' : roadHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle asphalt blotches & aggregate variation
  for (let i = 0; i < 240; i++) {
    const px = Math.floor(hash2d(i, 11) * size);
    const py = Math.floor(hash2d(i, 29) * size);
    const r = 10 + hash2d(i, 47) * 32;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.07)';
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine mineral stone speckle
  for (let i = 0; i < 4200; i++) {
    const px = Math.floor(hash2d(i, 71) * size);
    const py = Math.floor(hash2d(i, 97) * size);
    const bright = hash2d(i, 113) > 0.5;
    ctx.fillStyle = bright ? 'rgba(220,225,235,0.07)' : 'rgba(10,12,16,0.12)';
    ctx.fillRect(px, py, 2, 2);
  }

  // Glossy darkened tire-wear wheel tracks in both lanes
  const drawTrackGrad = (cx: number, width: number) => {
    const g = ctx.createLinearGradient(cx - width, 0, cx + width, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.18)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - width, 0, width * 2, size);
  };
  drawTrackGrad(128, 30);
  drawTrackGrad(196, 30);
  drawTrackGrad(316, 30);
  drawTrackGrad(384, 30);

  // Subtle transverse road expansion joint seams
  ctx.fillStyle = 'rgba(12,14,18,0.22)';
  ctx.fillRect(48, 126, size - 96, 3);
  ctx.fillRect(48, 382, size - 96, 3);

  // Concrete shoulder strips outside rumble curbs
  ctx.fillStyle = wet ? '#8f98a6' : '#c4cbd4';
  ctx.fillRect(0, 0, 22, size);
  ctx.fillRect(size - 22, 0, 22, size);

  // Alternating teal/white apex rumble curbs
  const kerbStart = 22;
  const kerbW = 28;
  for (let y = 0; y < size; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? kerbA : kerbB;
    ctx.fillRect(kerbStart, y, kerbW, 64);
    ctx.fillRect(size - kerbStart - kerbW, y, kerbW, 64);
  }

  // Crisp white edge lines & double solid white centerlines
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillRect(kerbStart + kerbW + 3, 0, 7, size);
  ctx.fillRect(size - kerbStart - kerbW - 10, 0, 7, size);
  ctx.fillRect(247, 0, 6, size);
  ctx.fillRect(259, 0, 6, size);

  // 2. Heightfield -> Fine-Grained Tangent-Space Normal Map
  const nSize = 256;
  const rawH = new Float32Array(nSize * nSize);
  for (let y = 0; y < nSize; y++) {
    for (let x = 0; x < nSize; x++) {
      let h = hash2d(x, y) * (wet ? 0.16 : 0.28) + hash2d(x >> 2, y >> 2) * (wet ? 0.08 : 0.14);
      if ((x >= 11 && x <= 25) || (x >= nSize - 25 && x <= nSize - 11)) {
        h += Math.sin((y / 32) * Math.PI * 2) * 0.45 + 0.25;
      }
      if (y === 63 || y === 191) h -= 0.25;
      rawH[y * nSize + x] = h;
    }
  }
  const heights = new Float32Array(nSize * nSize);
  for (let y = 0; y < nSize; y++) {
    for (let x = 0; x < nSize; x++) {
      const xm = (x - 1 + nSize) % nSize;
      const xp = (x + 1) % nSize;
      const ym = (y - 1 + nSize) % nSize;
      const yp = (y + 1) % nSize;
      heights[y * nSize + x] =
        (rawH[y * nSize + x] * 4 +
          rawH[y * nSize + xm] +
          rawH[y * nSize + xp] +
          rawH[ym * nSize + x] +
          rawH[yp * nSize + x]) /
        8;
    }
  }
  const normalC = heightToNormalCanvas(heights, nSize, wet ? 0.75 : 1.15);

  // 3. PBR Roughness Map (In Rain mode, low-roughness puddles 0.05..0.18 create mirror reflections!)
  const roughC = document.createElement('canvas');
  roughC.width = nSize;
  roughC.height = nSize;
  const rCtx = roughC.getContext('2d')!;
  rCtx.fillStyle = wet ? 'rgb(66,66,66)' : 'rgb(154,154,154)';
  rCtx.fillRect(0, 0, nSize, nSize);

  const patchCount = wet ? 68 : 40;
  for (let i = 0; i < patchCount; i++) {
    const px = hash2d(i, 311) * nSize;
    const py = hash2d(i, 353) * nSize;
    const rx = (wet ? 16 : 10) + hash2d(i, 389) * (wet ? 28 : 18);
    const ry = (wet ? 34 : 36) + hash2d(i, 409) * 58;
    const grad = rCtx.createRadialGradient(px, py, 2, px, py, Math.max(rx, ry));
    grad.addColorStop(0, wet ? 'rgba(12,12,12,0.88)' : 'rgba(62,62,62,0.42)');
    grad.addColorStop(1, wet ? 'rgba(66,66,66,0)' : 'rgba(154,154,154,0)');
    rCtx.fillStyle = grad;
    rCtx.fillRect(px - rx, py - ry, rx * 2, ry * 2);
  }

  for (const cx of [64, 98, 158, 192]) {
    const g = rCtx.createLinearGradient(cx - 18, 0, cx + 18, 0);
    g.addColorStop(0, wet ? 'rgba(66,66,66,0)' : 'rgba(154,154,154,0)');
    g.addColorStop(0.5, wet ? 'rgba(18,18,18,0.85)' : 'rgba(66,66,66,0.75)');
    g.addColorStop(1, wet ? 'rgba(66,66,66,0)' : 'rgba(154,154,154,0)');
    rCtx.fillStyle = g;
    rCtx.fillRect(cx - 18, 0, 36, nSize);
  }

  // Matte concrete shoulders & road paint
  rCtx.fillStyle = wet ? 'rgb(110,110,110)' : 'rgb(212,212,212)';
  rCtx.fillRect(0, 0, 26, nSize);
  rCtx.fillRect(nSize - 26, 0, 26, nSize);
  rCtx.fillRect(122, 0, 12, nSize);

  const albedo = new THREE.CanvasTexture(albedoC);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.anisotropy = 8;

  const normal = new THREE.CanvasTexture(normalC);
  normal.wrapS = THREE.RepeatWrapping;
  normal.wrapT = THREE.RepeatWrapping;
  normal.anisotropy = 4;

  const roughness = new THREE.CanvasTexture(roughC);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.anisotropy = 4;

  return {
    albedo,
    normal,
    roughness,
    dispose: () => {
      albedo.dispose();
      normal.dispose();
      roughness.dispose();
    },
  };
}

let cachedCarFlakeNormal: THREE.CanvasTexture | null = null;
/** Subtle metallic paint clearcoat micro-flake normal map for realistic automotive specular sparkle */
export function getCarFlakeNormalMap(): THREE.CanvasTexture {
  if (cachedCarFlakeNormal) return cachedCarFlakeNormal;
  const size = 128;
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      h[y * size + x] = hash2d(x, y) * 0.6 + hash2d(x + 17, y + 31) * 0.4;
    }
  }
  const c = heightToNormalCanvas(h, size, 0.35);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  cachedCarFlakeNormal = tex;
  return tex;
}

let cachedWaterNormal: THREE.CanvasTexture | null = null;
/** Ocean / harbor wave normal map so coastal waters reflect sunset & moonlight realistically */
export function getWaterNormalMap(): THREE.CanvasTexture {
  if (cachedWaterNormal) return cachedWaterNormal;
  const size = 256;
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      h[y * size + x] =
        Math.sin(u * 4 + v * 2) * 0.3 +
        Math.cos(u * 3 - v * 5) * 0.25 +
        Math.sin(u * 9 + v * 7) * 0.12 +
        hash2d(x, y) * 0.08;
    }
  }
  const c = heightToNormalCanvas(h, size, 1.8);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  cachedWaterNormal = tex;
  return tex;
}

/**
 * Generates a high-dynamic-range-style studio/sky PMREM reflection cube map!
 * Bright sun/moon orbs, horizon glow bands, and soft overhead sky panels create unmistakable
 * real-time automotive clearcoat and asphalt specular reflections.
 */
export function buildRichEnvironmentMap(
  renderer: THREE.WebGLRenderer,
  mode: 'morning' | 'evening' | 'night' | 'studio'
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();

  // Gradient reflection dome
  const domeC = document.createElement('canvas');
  domeC.width = 512;
  domeC.height = 256;
  const ctx = domeC.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);

  if (mode === 'morning') {
    g.addColorStop(0, '#1d4ed8');
    g.addColorStop(0.35, '#60a5fa');
    g.addColorStop(0.52, '#ffffff');
    g.addColorStop(0.58, '#bae6fd');
    g.addColorStop(1, '#334155');
  } else if (mode === 'evening') {
    g.addColorStop(0, '#4c3a5e');
    g.addColorStop(0.32, '#c07a84');
    g.addColorStop(0.5, '#ffedd5');
    g.addColorStop(0.58, '#fb923c');
    g.addColorStop(1, '#292524');
  } else if (mode === 'night') {
    g.addColorStop(0, '#070b1a');
    g.addColorStop(0.36, '#1e3a8a');
    g.addColorStop(0.5, '#93c5fd');
    g.addColorStop(0.58, '#1e293b');
    g.addColorStop(1, '#09090b');
  } else {
    // High-contrast Showroom Studio with crisp overhead softbox bands!
    g.addColorStop(0, '#0f172a');
    g.addColorStop(0.22, '#ffffff');
    g.addColorStop(0.34, '#38bdf8');
    g.addColorStop(0.52, '#1e1b4b');
    g.addColorStop(0.65, '#ff3d68');
    g.addColorStop(1, '#09090b');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);

  // Add intense sun / specular softbox highlights into equirectangular reflection dome
  const drawHotspot = (cx: number, cy: number, r: number, color: string) => {
    const sg = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    sg.addColorStop(0, color);
    sg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  };

  if (mode === 'studio') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(60, 42, 160, 22);
    ctx.fillRect(290, 42, 160, 22);
    drawHotspot(140, 125, 42, 'rgba(56,189,248,0.95)');
    drawHotspot(380, 125, 42, 'rgba(255,61,104,0.95)');
  } else if (mode === 'night') {
    drawHotspot(360, 82, 36, 'rgba(255,255,255,0.98)');
    // Streetlamp reflection streaks along horizon
    for (let i = 0; i < 8; i++) {
      drawHotspot(32 + i * 64, 126, 16, i % 2 === 0 ? 'rgba(254,215,170,0.85)' : 'rgba(56,189,248,0.8)');
    }
  } else {
    drawHotspot(370, mode === 'evening' ? 116 : 78, 48, 'rgba(255,255,245,1.0)');
    drawHotspot(130, 96, 36, 'rgba(255,245,230,0.65)');
  }

  const domeTex = new THREE.CanvasTexture(domeC);
  domeTex.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(40, 24, 16),
    new THREE.MeshBasicMaterial({ map: domeTex, side: THREE.BackSide })
  );
  envScene.add(dome);

  // Add over-bright (>1.0) HDR reflection cards so clearcoat highlights REALLY pop!
  const hdrSun = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(mode === 'evening' ? 3.2 : 2.8, mode === 'evening' ? 2.1 : 2.8, mode === 'night' ? 3.4 : 2.4),
      side: THREE.DoubleSide,
    })
  );
  hdrSun.position.set(16, 14, 12);
  hdrSun.lookAt(0, 0, 0);
  envScene.add(hdrSun);

  const hdrStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 4),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.8, 2.0, 2.4),
      side: THREE.DoubleSide,
    })
  );
  hdrStrip.position.set(0, 18, -8);
  hdrStrip.lookAt(0, 0, 0);
  envScene.add(hdrStrip);

  const rt = pmrem.fromScene(envScene, 0.02);
  domeTex.dispose();
  dome.geometry.dispose();
  (dome.material as THREE.Material).dispose();
  hdrSun.geometry.dispose();
  (hdrSun.material as THREE.Material).dispose();
  hdrStrip.geometry.dispose();
  (hdrStrip.material as THREE.Material).dispose();
  pmrem.dispose();
  return rt.texture;
}
