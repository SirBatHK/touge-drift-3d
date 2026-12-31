import * as THREE from 'three';
import { BiomeType, MapConfig, PaceNote, TimeOfDay, TrackDirection } from '../types/game';

export interface TrackSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  curvature: number; // signed: + right turn, - left turn
  distance: number;
}

export interface BuiltTrack {
  group: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  samples: TrackSample[];
  totalLength: number;
  roadWidth: number;
  skyColor: THREE.Color;
  fogColor: THREE.Color;
  isNight: boolean;
  minimapPoints: Array<{ x: number; z: number }>;
  minimapBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  getPaceNoteAt: (progress: number) => PaceNote | null;
  dispose: () => void;
}

interface BiomeVisuals {
  roadHex: string;
  kerbA: string;
  kerbB: string;
  railColor: string;
  hillColor: string;
  waterColor: string;
  mountainColor: string;
  treePrimary: string;
  treeSecondary: string;
  sceneryStyle: 'coastal-valley' | 'sakura' | 'snow' | 'cyber-city' | 'volcano' | 'canyon' | 'bamboo' | 'parking';
  hasBalloons: boolean;
}

const BIOME_VISUALS: Record<BiomeType, BiomeVisuals> = {
  'ocean-bridge': { roadHex: '#3f4249', kerbA: '#1d8a75', kerbB: '#f1f5f9', railColor: '#c8232c', hillColor: '#6d824b', waterColor: '#2c7da0', mountainColor: '#8d8c8a', treePrimary: '#2d6a36', treeSecondary: '#448c46', sceneryStyle: 'coastal-valley', hasBalloons: true },
  'ancient-temple': { roadHex: '#46433e', kerbA: '#b45309', kerbB: '#f5f5f4', railColor: '#991b1b', hillColor: '#5c7842', waterColor: '#2a6f68', mountainColor: '#78716c', treePrimary: '#2e6632', treeSecondary: '#548c3e', sceneryStyle: 'coastal-valley', hasBalloons: false },
  'sakura': { roadHex: '#41444c', kerbA: '#ec4899', kerbB: '#fff1f2', railColor: '#be185d', hillColor: '#6b8e4e', waterColor: '#3b82f6', mountainColor: '#9ca3af', treePrimary: '#f9a8d4', treeSecondary: '#fbcfe8', sceneryStyle: 'sakura', hasBalloons: true },
  'windmill-meadow': { roadHex: '#444850', kerbA: '#dc2626', kerbB: '#f8fafc', railColor: '#d97706', hillColor: '#749844', waterColor: '#38bdf8', mountainColor: '#94a3b8', treePrimary: '#36753b', treeSecondary: '#559646', sceneryStyle: 'coastal-valley', hasBalloons: true },
  'lake-castle': { roadHex: '#42444a', kerbA: '#0d9488', kerbB: '#f8fafc', railColor: '#b91c1c', hillColor: '#5c7a48', waterColor: '#1d6f8a', mountainColor: '#7c8594', treePrimary: '#285e33', treeSecondary: '#3f7d44', sceneryStyle: 'coastal-valley', hasBalloons: false },
  'christmas-snow': { roadHex: '#3c414d', kerbA: '#dc2626', kerbB: '#f8fafc', railColor: '#dc2626', hillColor: '#dde7f0', waterColor: '#3b82f6', mountainColor: '#94a3b8', treePrimary: '#1e5c34', treeSecondary: '#e2e8f0', sceneryStyle: 'snow', hasBalloons: true },
  'sky-jump': { roadHex: '#3d4554', kerbA: '#0284c7', kerbB: '#f8fafc', railColor: '#0ea5e9', hillColor: '#93c5fd', waterColor: '#60a5fa', mountainColor: '#cbd5e1', treePrimary: '#38bdf8', treeSecondary: '#e0f2fe', sceneryStyle: 'coastal-valley', hasBalloons: true },
  'starlight-snow': { roadHex: '#394050', kerbA: '#6366f1', kerbB: '#f8fafc', railColor: '#818cf8', hillColor: '#cbd5e1', waterColor: '#1e3a8a', mountainColor: '#64748b', treePrimary: '#2e5d4b', treeSecondary: '#e0e7ff', sceneryStyle: 'snow', hasBalloons: false },
  'bamboo-mist': { roadHex: '#3d3f3c', kerbA: '#4d7c0f', kerbB: '#f7fee7', railColor: '#3f6212', hillColor: '#4c7036', waterColor: '#1f6f5b', mountainColor: '#6b7d6e', treePrimary: '#4d7c0f', treeSecondary: '#84cc16', sceneryStyle: 'bamboo', hasBalloons: false },
  'waterfall': { roadHex: '#3e444c', kerbA: '#0284c7', kerbB: '#f8fafc', railColor: '#c8232c', hillColor: '#507d44', waterColor: '#0ea5e9', mountainColor: '#768591', treePrimary: '#276634', treeSecondary: '#468a4d', sceneryStyle: 'coastal-valley', hasBalloons: true },
  'midnight-harbor': { roadHex: '#373d49', kerbA: '#f97316', kerbB: '#f8fafc', railColor: '#ea580c', hillColor: '#26384d', waterColor: '#143c5e', mountainColor: '#334155', treePrimary: '#2b4c5e', treeSecondary: '#f97316', sceneryStyle: 'cyber-city', hasBalloons: false },
  'moonlit-castle': { roadHex: '#3b3c46', kerbA: '#7c3aed', kerbB: '#f1f5f9', railColor: '#6d28d9', hillColor: '#363b54', waterColor: '#1e294b', mountainColor: '#475569', treePrimary: '#2c3e4c', treeSecondary: '#4b5563', sceneryStyle: 'coastal-valley', hasBalloons: false },
  'sunny-coast': { roadHex: '#464a52', kerbA: '#f97316', kerbB: '#ffffff', railColor: '#e11d48', hillColor: '#7e9a50', waterColor: '#0284c7', mountainColor: '#9ca3af', treePrimary: '#2e7d32', treeSecondary: '#4caf50', sceneryStyle: 'coastal-valley', hasBalloons: true },
  'deep-sea': { roadHex: '#2f4054', kerbA: '#06b6d4', kerbB: '#e0f2fe', railColor: '#0891b2', hillColor: '#164e63', waterColor: '#083344', mountainColor: '#155e75', treePrimary: '#0e7490', treeSecondary: '#22d3ee', sceneryStyle: 'cyber-city', hasBalloons: false },
  'candy-land': { roadHex: '#524066', kerbA: '#f472b6', kerbB: '#ffffff', railColor: '#ec4899', hillColor: '#f9a8d4', waterColor: '#38bdf8', mountainColor: '#c4b5fd', treePrimary: '#ec4899', treeSecondary: '#facc15', sceneryStyle: 'sakura', hasBalloons: true },
  'autumn-onsen': { roadHex: '#403d3b', kerbA: '#ea580c', kerbB: '#fef3c7', railColor: '#b91c1c', hillColor: '#8c6239', waterColor: '#2c7a7b', mountainColor: '#8a6b5e', treePrimary: '#d9480f', treeSecondary: '#f59e0b', sceneryStyle: 'sakura', hasBalloons: true },
  'sunset-flower': { roadHex: '#444247', kerbA: '#f59e0b', kerbB: '#fffbeb', railColor: '#dc2626', hillColor: '#848c42', waterColor: '#3b82f6', mountainColor: '#9c7c6c', treePrimary: '#ca8a04', treeSecondary: '#f59e0b', sceneryStyle: 'coastal-valley', hasBalloons: true },
  'volcano-ash': { roadHex: '#3a3635', kerbA: '#f97316', kerbB: '#fef08a', railColor: '#ea580c', hillColor: '#574c47', waterColor: '#9a3412', mountainColor: '#44403c', treePrimary: '#57534e', treeSecondary: '#f97316', sceneryStyle: 'volcano', hasBalloons: false },
  'night-park': { roadHex: '#37384d', kerbA: '#ec4899', kerbB: '#38bdf8', railColor: '#db2777', hillColor: '#2e2b4d', waterColor: '#1e1b4b', mountainColor: '#4338ca', treePrimary: '#4f46e5', treeSecondary: '#f472b6', sceneryStyle: 'cyber-city', hasBalloons: true },
  'lunar-base': { roadHex: '#49505c', kerbA: '#38bdf8', kerbB: '#f1f5f9', railColor: '#0284c7', hillColor: '#64748b', waterColor: '#334155', mountainColor: '#475569', treePrimary: '#64748b', treeSecondary: '#94a3b8', sceneryStyle: 'canyon', hasBalloons: false },
  'coral-maze': { roadHex: '#3b4a54', kerbA: '#fb7185', kerbB: '#ccfbf1', railColor: '#f43f5e', hillColor: '#2d7a73', waterColor: '#0e7490', mountainColor: '#528f88', treePrimary: '#fb7185', treeSecondary: '#2dd4bf', sceneryStyle: 'canyon', hasBalloons: false },
  'cliff-jump': { roadHex: '#45413e', kerbA: '#ef4444', kerbB: '#facc15', railColor: '#dc2626', hillColor: '#8c6643', waterColor: '#2b6cb0', mountainColor: '#7c5c43', treePrimary: '#3f6e38', treeSecondary: '#a16207', sceneryStyle: 'canyon', hasBalloons: true },
  'neon-cyber': { roadHex: '#2f3547', kerbA: '#d946ef', kerbB: '#22d3ee', railColor: '#06b6d4', hillColor: '#1e1b38', waterColor: '#0f172a', mountainColor: '#312e81', treePrimary: '#1e293b', treeSecondary: '#22d3ee', sceneryStyle: 'cyber-city', hasBalloons: false },
  'cloud-tea': { roadHex: '#40454a', kerbA: '#16a34a', kerbB: '#f8fafc', railColor: '#c8232c', hillColor: '#528c45', waterColor: '#38bdf8', mountainColor: '#7a8f7c', treePrimary: '#2b6e34', treeSecondary: '#4ade80', sceneryStyle: 'coastal-valley', hasBalloons: true },
  'aurora-snow': { roadHex: '#394252', kerbA: '#10b981', kerbB: '#ecfdf5', railColor: '#059669', hillColor: '#cfdce8', waterColor: '#1e3a5f', mountainColor: '#64748b', treePrimary: '#1d5e48', treeSecondary: '#a7f3d0', sceneryStyle: 'snow', hasBalloons: false },
  'sleepless-city': { roadHex: '#343844', kerbA: '#f59e0b', kerbB: '#f8fafc', railColor: '#f59e0b', hillColor: '#222634', waterColor: '#172554', mountainColor: '#334155', treePrimary: '#27272a', treeSecondary: '#fbbf24', sceneryStyle: 'cyber-city', hasBalloons: false },
  'mountain-fort': { roadHex: '#3e3b3c', kerbA: '#dc2626', kerbB: '#fef08a', railColor: '#dc2626', hillColor: '#4e5c42', waterColor: '#1e3a5f', mountainColor: '#57534e', treePrimary: '#2c5432', treeSecondary: '#f59e0b', sceneryStyle: 'coastal-valley', hasBalloons: false },
  'ghost-mountain': { roadHex: '#353745', kerbA: '#8b5cf6', kerbB: '#e2e8f0', railColor: '#7c3aed', hillColor: '#2a3338', waterColor: '#1e1b4b', mountainColor: '#3f3f46', treePrimary: '#1f3d2e', treeSecondary: '#4c1d95', sceneryStyle: 'coastal-valley', hasBalloons: false },
  'grand-circuit': { roadHex: '#41444a', kerbA: '#ef4444', kerbB: '#ffffff', railColor: '#dc2626', hillColor: '#598a44', waterColor: '#2563eb', mountainColor: '#94a3b8', treePrimary: '#2d6e35', treeSecondary: '#4c944c', sceneryStyle: 'coastal-valley', hasBalloons: true },
  'red-canyon': { roadHex: '#4d413b', kerbA: '#ea580c', kerbB: '#fef3c7', railColor: '#c2410c', hillColor: '#b4532a', waterColor: '#3b82f6', mountainColor: '#9a3412', treePrimary: '#7c2d12', treeSecondary: '#c2410c', sceneryStyle: 'canyon', hasBalloons: true },
  'lava-volcano': { roadHex: '#3b3536', kerbA: '#ef4444', kerbB: '#fde047', railColor: '#dc2626', hillColor: '#4a3533', waterColor: '#dc2626', mountainColor: '#3f2e2e', treePrimary: '#292524', treeSecondary: '#ef4444', sceneryStyle: 'volcano', hasBalloons: false },
  'golden-metro': { roadHex: '#3e3c38', kerbA: '#eab308', kerbB: '#fef9c3', railColor: '#ca8a04', hillColor: '#4a4332', waterColor: '#1e3a5f', mountainColor: '#6b5e3c', treePrimary: '#713f12', treeSecondary: '#facc15', sceneryStyle: 'cyber-city', hasBalloons: false },
  'steel-dock': { roadHex: '#3a3e46', kerbA: '#eab308', kerbB: '#18181b', railColor: '#f59e0b', hillColor: '#2d3748', waterColor: '#1a365d', mountainColor: '#4a5568', treePrimary: '#334155', treeSecondary: '#f97316', sceneryStyle: 'cyber-city', hasBalloons: false },
  'spiral-tower': { roadHex: '#42464f', kerbA: '#ef4444', kerbB: '#f8fafc', railColor: '#dc2626', hillColor: '#1e2430', waterColor: '#0f172a', mountainColor: '#334155', treePrimary: '#475569', treeSecondary: '#38bdf8', sceneryStyle: 'parking', hasBalloons: false },
  'akina-touge': { roadHex: '#3c4048', kerbA: '#1d8a75', kerbB: '#f1f5f9', railColor: '#c8232c', hillColor: '#3a593b', waterColor: '#1e3a5f', mountainColor: '#475569', treePrimary: '#225432', treeSecondary: '#367540', sceneryStyle: 'coastal-valley', hasBalloons: false },
};

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Smooth control points with Chaikin corner refinement so roads flow organically like real touge highways */
function smoothControlPoints(pts: THREE.Vector3[], passes = 1): THREE.Vector3[] {
  let curr = pts;
  for (let p = 0; p < passes; p++) {
    const next: THREE.Vector3[] = [curr[0].clone()];
    for (let i = 0; i < curr.length - 1; i++) {
      const a = curr[i];
      const b = curr[i + 1];
      next.push(new THREE.Vector3().lerpVectors(a, b, 0.25));
      next.push(new THREE.Vector3().lerpVectors(a, b, 0.75));
    }
    next.push(curr[curr.length - 1].clone());
    curr = next;
  }
  return curr;
}

function generateControlPoints(map: MapConfig): THREE.Vector3[] {
  if (map.layoutType === 'custom-points' && map.customPoints && map.customPoints.length >= 6) {
    return map.customPoints.map((p) => new THREE.Vector3(p.x, p.y, p.z));
  }

  const pts: THREE.Vector3[] = [];

  if (map.layoutType === 'spiral-tower') {
    const loops = 14;
    const stepsPerLoop = 12;
    const totalSteps = loops * stepsPerLoop;
    const radius = 64;
    const dropPerLoop = 13.5;
    pts.push(new THREE.Vector3(radius, loops * dropPerLoop + 4, -60));
    pts.push(new THREE.Vector3(radius, loops * dropPerLoop + 2, -28));
    for (let i = 0; i <= totalSteps; i++) {
      const theta = (i / stepsPerLoop) * Math.PI * 2;
      const y = (loops - i / stepsPerLoop) * dropPerLoop;
      pts.push(new THREE.Vector3(Math.cos(theta) * radius, y, Math.sin(theta) * radius));
    }
    pts.push(new THREE.Vector3(radius, -3, 40));
    pts.push(new THREE.Vector3(radius, -5, 95));
    return pts;
  }

  if (map.layoutType === 'akina-five-hairpins') {
    const y0 = 170;
    pts.push(new THREE.Vector3(0, y0, 0));
    const opener: Array<[number, number, number]> = [
      [0, -3, 95],
      [20, -7, 195],
      [85, -12, 290],
      [60, -17, 395],
      [-25, -23, 485],
      [-85, -29, 580],
      [-45, -35, 680],
      [40, -41, 775],
      [115, -47, 870],
      [145, -53, 975],
    ];
    for (const [ox, oy, oz] of opener) {
      pts.push(new THREE.Vector3(ox, y0 + oy, oz));
    }
    let hx = 145;
    let hy = y0 - 53;
    let hz = 975;
    for (let h = 0; h < 5; h++) {
      const dir = h % 2 === 0 ? -1 : 1;
      pts.push(new THREE.Vector3(hx + dir * 135, hy - 5, hz + 65));
      pts.push(new THREE.Vector3(hx + dir * 225, hy - 11, hz + 115));
      pts.push(new THREE.Vector3(hx + dir * 175, hy - 17, hz + 175));
      hx += dir * 45;
      hy -= 22;
      hz += 215;
      pts.push(new THREE.Vector3(hx, hy, hz));
    }
    pts.push(new THREE.Vector3(hx + 75, hy - 5, hz + 120));
    pts.push(new THREE.Vector3(hx + 25, hy - 9, hz + 250));
    pts.push(new THREE.Vector3(hx - 20, hy - 12, hz + 370));
    return pts;
  }

  // Smooth, readable wide touge roads with sweeping rhythm (inspired by drift.kogfu.com)
  const rand = seededRandom(map.seed * 7919 + 17);
  const segments = Math.round(30 * map.lengthScale);
  let x = 0;
  let y = map.layoutType === 'cliff-downhill' ? 145 : 22;
  let z = 0;
  let heading = 0;

  pts.push(new THREE.Vector3(x, y, z));
  z += 95;
  pts.push(new THREE.Vector3(x, y, z));

  for (let i = 0; i < segments; i++) {
    const progress = i / segments;
    let stepLen = 88 + rand() * 30;
    let deltaAngle = 0;

    if (map.layoutType === 'coastal-sweep') {
      deltaAngle = Math.sin(progress * Math.PI * 5 + map.seed) * 0.44 * map.turnIntensity;
      stepLen = 98 + rand() * 24;
    } else if (map.layoutType === 'hairpins') {
      if (i % 5 === 2) {
        const dir = i % 10 === 2 ? 1 : -1;
        deltaAngle = dir * 1.15;
        stepLen = 76;
      } else {
        deltaAngle = Math.sin(i * 0.55) * 0.35 * map.turnIntensity;
      }
    } else if (map.layoutType === 'technical-maze') {
      const wave = Math.sin(i * 0.85 + map.seed) * 0.72 + (rand() - 0.5) * 0.35;
      deltaAngle = wave * map.turnIntensity;
      stepLen = 76 + rand() * 22;
    } else if (map.layoutType === 'circuit') {
      deltaAngle = (0.28 + Math.sin(i * 0.72) * 0.42) * map.turnIntensity;
      stepLen = 90 + rand() * 20;
    } else if (map.layoutType === 'cliff-downhill') {
      deltaAngle = Math.sin(i * 0.65 + map.seed) * 0.68 * map.turnIntensity;
      stepLen = 88 + rand() * 24;
    } else {
      deltaAngle = (Math.sin(i * 0.58 + map.seed) * 0.5 + (rand() - 0.5) * 0.28) * map.turnIntensity;
    }

    heading += deltaAngle;
    if (map.layoutType !== 'circuit' && Math.abs(heading) > 1.65) {
      heading *= 0.72;
    }

    x += Math.sin(heading) * stepLen;
    z += Math.cos(heading) * stepLen;

    if (map.layoutType === 'cliff-downhill') {
      y -= (3.2 + rand() * 2.0) * map.elevationScale;
    } else {
      y += Math.sin(progress * Math.PI * 3.5 + map.seed) * 4.5 * map.elevationScale;
      y = Math.max(6, y);
    }

    pts.push(new THREE.Vector3(x, y, z));
  }

  x += Math.sin(heading) * 110;
  z += Math.cos(heading) * 110;
  pts.push(new THREE.Vector3(x, y, z));
  return smoothControlPoints(pts, 1);
}

/**
 * Generates crisp weathered asphalt with realistic surface variation,
 * double solid white centerlines, solid white edge lines, and alternating teal/white curbs!
 */
function makeAsphaltTexture(visuals: BiomeVisuals): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = visuals.roadHex;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle weathered asphalt patches & tire wear tracks
  for (let i = 0; i < 180; i++) {
    const px = (i * 137) % 512;
    const py = (i * 293) % 512;
    const r = 16 + (i % 5) * 14;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle darker wheel-path grooves in each lane
  ctx.fillStyle = 'rgba(0,0,0,0.09)';
  ctx.fillRect(110, 0, 36, 512);
  ctx.fillRect(178, 0, 36, 512);
  ctx.fillRect(298, 0, 36, 512);
  ctx.fillRect(366, 0, 36, 512);

  // Concrete shoulder strips outside rumble curbs
  ctx.fillStyle = '#c8ced6';
  ctx.fillRect(0, 0, 22, 512);
  ctx.fillRect(490, 0, 22, 512);

  // Alternating teal/white (or biome) apex rumble curbs
  const kerbStart = 22;
  const kerbW = 28;
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? visuals.kerbA : visuals.kerbB;
    ctx.fillRect(kerbStart, y, kerbW, 64);
    ctx.fillRect(512 - kerbStart - kerbW, y, kerbW, 64);
  }

  // Solid crisp white lane edge lines
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fillRect(kerbStart + kerbW + 3, 0, 7, 512);
  ctx.fillRect(512 - kerbStart - kerbW - 10, 0, 7, 512);

  // Crisp double solid white touge centerlines (exact drift.kogfu.com look!)
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillRect(247, 0, 6, 512);
  ctx.fillRect(259, 0, 6, 512);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Procedural gradient sky dome texture with sun/moon disc & soft clouds */
function makeSkyDomeTexture(mode: 'morning' | 'evening' | 'night'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);

  if (mode === 'morning') {
    g.addColorStop(0, '#2563eb');
    g.addColorStop(0.45, '#60a5fa');
    g.addColorStop(0.72, '#bae6fd');
    g.addColorStop(1, '#f0f9ff');
  } else if (mode === 'evening') {
    // Warm pink-orange-peach sunset matching drift.kogfu.com!
    g.addColorStop(0, '#7c657b');
    g.addColorStop(0.35, '#c48a8a');
    g.addColorStop(0.62, '#e6b19a');
    g.addColorStop(0.84, '#f7d6be');
    g.addColorStop(1, '#f4d9c6');
  } else {
    g.addColorStop(0, '#070b1a');
    g.addColorStop(0.5, '#131d3d');
    g.addColorStop(0.82, '#24355e');
    g.addColorStop(1, '#1e293b');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);

  // Soft wispy clouds or stars
  if (mode === 'night') {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 120; i++) {
      const sx = (i * 97) % 512;
      const sy = (i * 43) % 140;
      ctx.fillRect(sx, sy, i % 3 === 0 ? 2 : 1, i % 3 === 0 ? 2 : 1);
    }
    // Glowing moon
    const mg = ctx.createRadialGradient(380, 72, 4, 380, 72, 34);
    mg.addColorStop(0, 'rgba(255,255,240,0.95)');
    mg.addColorStop(0.4, 'rgba(191,219,254,0.35)');
    mg.addColorStop(1, 'rgba(191,219,254,0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(380, 72, 34, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Glowing Sun disc
    const sunY = mode === 'evening' ? 148 : 88;
    const sg = ctx.createRadialGradient(390, sunY, 8, 390, sunY, 55);
    sg.addColorStop(0, 'rgba(255,252,235,0.98)');
    sg.addColorStop(0.35, 'rgba(254,215,170,0.45)');
    sg.addColorStop(1, 'rgba(254,215,170,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(390, sunY, 55, 0, Math.PI * 2);
    ctx.fill();

    // Soft clouds
    ctx.fillStyle = mode === 'evening' ? 'rgba(255,230,215,0.22)' : 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 18; i++) {
      const cx = (i * 73) % 512;
      const cy = 60 + (i % 5) * 20;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 42 + (i % 3) * 18, 9 + (i % 3) * 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function getSkyAndLightPreset(timeOfDay: TimeOfDay, mapDefault: Exclude<TimeOfDay, 'default'>) {
  const effective = timeOfDay === 'default' ? mapDefault : timeOfDay;
  if (effective === 'morning') {
    return {
      mode: 'morning' as const,
      sky: new THREE.Color('#7dd3fc'),
      fog: new THREE.Color('#c7e8fb'),
      sunColor: '#fffbeb',
      sunIntensity: 1.85,
      hemiSky: '#e0f2fe',
      hemiGround: '#4b6344',
      hemiIntensity: 1.15,
      isNight: false,
    };
  }
  if (effective === 'evening') {
    return {
      mode: 'evening' as const,
      sky: new THREE.Color('#e6b19a'),
      fog: new THREE.Color('#e4c0ab'),
      sunColor: '#ffe1be',
      sunIntensity: 1.7,
      hemiSky: '#f5ccb8',
      hemiGround: '#4d5c3a',
      hemiIntensity: 1.05,
      isNight: false,
    };
  }
  return {
    mode: 'night' as const,
    sky: new THREE.Color('#131d3d'),
    fog: new THREE.Color('#172342'),
    sunColor: '#bfdbfe',
    sunIntensity: 1.15, // Moonlit visibility so asphalt & scenery stay readable!
    hemiSky: '#60a5fa',
    hemiGround: '#243047',
    hemiIntensity: 0.95,
    isNight: true,
  };
}

/** Creates a procedural studio/sky environment cubemap via PMREMGenerator so PBR cars shine richly */
export function buildEnvironmentReflection(renderer: THREE.WebGLRenderer, isNight: boolean): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(isNight ? '#1e2948' : '#e2d2c8');

  const topPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    new THREE.MeshBasicMaterial({ color: isNight ? '#60a5fa' : '#fff7ed', side: THREE.DoubleSide })
  );
  topPanel.position.set(0, 12, 0);
  topPanel.rotation.x = Math.PI / 2;
  envScene.add(topPanel);

  const sideWarm = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 12),
    new THREE.MeshBasicMaterial({ color: isNight ? '#f43f5e' : '#fed7aa', side: THREE.DoubleSide })
  );
  sideWarm.position.set(14, 4, 0);
  sideWarm.rotation.y = Math.PI / 2;
  envScene.add(sideWarm);

  const sideCool = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 12),
    new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide })
  );
  sideCool.position.set(-14, 4, 0);
  sideCool.rotation.y = Math.PI / 2;
  envScene.add(sideCool);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

export function buildTrack(
  map: MapConfig,
  direction: TrackDirection,
  timeOfDay: TimeOfDay,
  lowDetail = false
): BuiltTrack {
  const group = new THREE.Group();
  const visuals = BIOME_VISUALS[map.biome] ?? BIOME_VISUALS['ocean-bridge'];
  const skyPreset = getSkyAndLightPreset(timeOfDay, map.defaultTime);

  const rawPoints = generateControlPoints(map);
  const orderedPoints = direction === 'reverse' && map.bidirectional ? [...rawPoints].reverse() : rawPoints;

  const curve = new THREE.CatmullRomCurve3(orderedPoints, false, 'catmullrom', 0.5);
  const totalLength = curve.getLength();
  const sampleCount = Math.min(960, Math.max(280, Math.round(totalLength / 4.2)));

  const samples: TrackSample[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= sampleCount; i++) {
    const u = i / sampleCount;
    const position = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    if (right.lengthSq() < 0.001) right.set(1, 0, 0);
    samples.push({ position, tangent, right, curvature: 0, distance: u * totalLength });
  }

  for (let i = 1; i < samples.length - 1; i++) {
    const prev = samples[i - 1].tangent;
    const next = samples[i + 1].tangent;
    const crossY = prev.z * next.x - prev.x * next.z;
    const ds = Math.max(0.1, samples[i + 1].distance - samples[i - 1].distance);
    samples[i].curvature = crossY / ds;
  }

  // Track bounds & minimap
  let minY = Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const minimapPoints: Array<{ x: number; z: number }> = [];

  for (let i = 0; i < samples.length; i++) {
    const p = samples[i].position;
    if (p.y < minY) minY = p.y;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
    if (i % 4 === 0 || i === samples.length - 1) minimapPoints.push({ x: p.x, z: p.z });
  }
  const centerX = (minX + maxX) * 0.5;
  const centerZ = (minZ + maxZ) * 0.5;

  // 1. Sky Dome
  const skyTex = makeSkyDomeTexture(skyPreset.mode);
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(1800, 24, 16),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
  );
  skyDome.position.set(centerX, minY + 50, centerZ);
  group.add(skyDome);

  // 2. Road Ribbon (PROPER UPWARD-FACING WINDING so sunlight lights the asphalt!)
  const halfW = map.roadWidth * 0.5;
  const roadPos: number[] = [];
  const roadNorm: number[] = [];
  const roadUvs: number[] = [];
  const roadIdx: number[] = [];

  // Also add thick concrete roadbed side-skirts so elevated bridges/slopes look solid!
  const skirtPos: number[] = [];
  const skirtNorm: number[] = [];
  const skirtIdx: number[] = [];
  let sVert = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const lPt = s.position.clone().addScaledVector(s.right, -halfW);
    const rPt = s.position.clone().addScaledVector(s.right, halfW);
    roadPos.push(lPt.x, lPt.y, lPt.z, rPt.x, rPt.y, rPt.z);
    roadNorm.push(0, 1, 0, 0, 1, 0);
    const vCoord = s.distance / 15;
    roadUvs.push(0, vCoord, 1, vCoord);

    if (i < samples.length - 1) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      // CCW winding when viewed from +Y above: (a, b, c) and (b, d, c)!
      roadIdx.push(a, b, c, b, d, c);

      // Concrete roadbed embankment skirt on both sides
      const sNext = samples[i + 1];
      for (const side of [-1, 1]) {
        const p0 = s.position.clone().addScaledVector(s.right, side * halfW);
        const p1 = sNext.position.clone().addScaledVector(sNext.right, side * halfW);
        const drop = 4.5;
        skirtPos.push(
          p0.x, p0.y, p0.z,
          p0.x, p0.y - drop, p0.z,
          p1.x, p1.y, p1.z,
          p1.x, p1.y - drop, p1.z
        );
        for (let k = 0; k < 4; k++) skirtNorm.push(side * s.right.x, 0.15, side * s.right.z);
        skirtIdx.push(sVert, sVert + 1, sVert + 2, sVert + 2, sVert + 1, sVert + 3);
        sVert += 4;
      }
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
  roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roadNorm, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIdx);

  const asphaltTex = makeAsphaltTexture(visuals);
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.82,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  group.add(new THREE.Mesh(roadGeo, roadMat));

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPos, 3));
  skirtGeo.setAttribute('normal', new THREE.Float32BufferAttribute(skirtNorm, 3));
  skirtGeo.setIndex(skirtIdx);
  const skirtMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.9, side: THREE.DoubleSide });
  group.add(new THREE.Mesh(skirtGeo, skirtMat));

  // 3. 3D Slatted Red Metal Guardrails (Top Rail + Mid Rail + Instanced Vertical Posts + White Reflectors!)
  const topRailPos: number[] = [];
  const topRailNorm: number[] = [];
  const topRailIdx: number[] = [];
  let rVert = 0;
  const postMatrices: THREE.Matrix4[] = [];
  const reflectorMatrices: THREE.Matrix4[] = [];
  const lampMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (const side of [-1, 1]) {
    for (let i = 0; i < samples.length - 1; i++) {
      const u = i / (samples.length - 1);
      const isUnrailed = map.hazards.some(
        (h) => h.type === 'narrow-trestle' && Math.abs(h.t - u) < 0.03
      );
      if (isUnrailed) continue;

      const s0 = samples[i];
      const s1 = samples[i + 1];
      const offset = side * (halfW + 0.12);
      const p0 = s0.position.clone().addScaledVector(s0.right, offset);
      const p1 = s1.position.clone().addScaledVector(s1.right, offset);

      // Horizontal rail beam (height 0.72..0.98)
      topRailPos.push(
        p0.x, p0.y + 0.74, p0.z,
        p0.x, p0.y + 0.98, p0.z,
        p1.x, p1.y + 0.74, p1.z,
        p1.x, p1.y + 0.98, p1.z
      );
      const nx = -side * s0.right.x;
      const nz = -side * s0.right.z;
      for (let k = 0; k < 4; k++) topRailNorm.push(nx, 0.25, nz);
      topRailIdx.push(rVert, rVert + 1, rVert + 2, rVert + 2, rVert + 1, rVert + 3);
      rVert += 4;

      // Vertical guardrail slats every sample
      if (i % (lowDetail ? 2 : 1) === 0) {
        dummy.position.set(p0.x, p0.y + 0.48, p0.z);
        dummy.rotation.set(0, Math.atan2(s0.tangent.x, s0.tangent.z), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postMatrices.push(dummy.matrix.clone());

        // White reflector tabs every 4 slats
        if (i % 4 === 0) {
          dummy.position.set(p0.x - side * s0.right.x * 0.08, p0.y + 0.85, p0.z - side * s0.right.z * 0.08);
          dummy.updateMatrix();
          reflectorMatrices.push(dummy.matrix.clone());
        }
      }

      // Roadside twin-arm streetlamps on one side every 18 samples
      if (side === -1 && i % 18 === 4) {
        const lp = s0.position.clone().addScaledVector(s0.right, -(halfW + 1.0));
        dummy.position.set(lp.x, lp.y, lp.z);
        dummy.rotation.set(0, Math.atan2(s0.tangent.x, s0.tangent.z), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lampMatrices.push(dummy.matrix.clone());
      }
    }
  }

  const railGeo = new THREE.BufferGeometry();
  railGeo.setAttribute('position', new THREE.Float32BufferAttribute(topRailPos, 3));
  railGeo.setAttribute('normal', new THREE.Float32BufferAttribute(topRailNorm, 3));
  railGeo.setIndex(topRailIdx);
  const railMat = new THREE.MeshStandardMaterial({
    color: visuals.railColor,
    roughness: 0.45,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });
  group.add(new THREE.Mesh(railGeo, railMat));

  const postGeo = new THREE.BoxGeometry(0.14, 0.96, 0.14);
  const postInst = new THREE.InstancedMesh(postGeo, railMat, postMatrices.length);
  postMatrices.forEach((m, i) => postInst.setMatrixAt(i, m));
  postInst.instanceMatrix.needsUpdate = true;
  group.add(postInst);

  const refGeo = new THREE.BoxGeometry(0.06, 0.16, 0.22);
  const refMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const refInst = new THREE.InstancedMesh(refGeo, refMat, reflectorMatrices.length);
  reflectorMatrices.forEach((m, i) => refInst.setMatrixAt(i, m));
  refInst.instanceMatrix.needsUpdate = true;
  group.add(refInst);

  // Streetlamps
  const lampGeo = new THREE.CylinderGeometry(0.12, 0.16, 6.2, 6);
  lampGeo.translate(0, 3.1, 0);
  const lampInst = new THREE.InstancedMesh(lampGeo, railMat, lampMatrices.length);
  lampMatrices.forEach((m, i) => lampInst.setMatrixAt(i, m));
  lampInst.instanceMatrix.needsUpdate = true;
  group.add(lampInst);

  // 4. Rolling 3D Hillside Ground + Distant Mountain Silhouettes (skip hills inside Spiral Parking Tower)
  const waterPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(5200, 5200),
    new THREE.MeshStandardMaterial({ color: visuals.waterColor, roughness: 0.55, metalness: 0.22 })
  );
  waterPlane.rotation.x = -Math.PI / 2;
  waterPlane.position.set(centerX, minY - 11, centerZ);
  group.add(waterPlane);

  // Sculpted roadside valley terrain ribbon along both sides of the track (never clips road!)
  const terrainPos: number[] = [];
  const terrainIdx: number[] = [];
  let tVert = 0;
  const hillMat = new THREE.MeshStandardMaterial({
    color: visuals.hillColor,
    roughness: 0.92,
    metalness: 0.02,
    flatShading: true,
    side: THREE.DoubleSide,
  });

  if (map.layoutType !== 'spiral-tower') {
    for (const side of [-1, 1]) {
      for (let i = 0; i < samples.length - 1; i += 2) {
        const s0 = samples[i];
        const s1 = samples[Math.min(samples.length - 1, i + 2)];
        const innerOff = side * (halfW + 1.8);
        const midOff = side * (halfW + 38);
        const farOff = side * (halfW + 120);

        const hMid0 = Math.sin(i * 0.18 + map.seed + side) * 10 + 4;
        const hMid1 = Math.sin((i + 2) * 0.18 + map.seed + side) * 10 + 4;
        const hFar0 = Math.cos(i * 0.11 + map.seed) * 18 - 6;
        const hFar1 = Math.cos((i + 2) * 0.11 + map.seed) * 18 - 6;

        const a0 = s0.position.clone().addScaledVector(s0.right, innerOff);
        a0.y -= 1.5;
        const b0 = s0.position.clone().addScaledVector(s0.right, midOff);
        b0.y += hMid0;
        const c0 = s0.position.clone().addScaledVector(s0.right, farOff);
        c0.y += hFar0;

        const a1 = s1.position.clone().addScaledVector(s1.right, innerOff);
        a1.y -= 1.5;
        const b1 = s1.position.clone().addScaledVector(s1.right, midOff);
        b1.y += hMid1;
        const c1 = s1.position.clone().addScaledVector(s1.right, farOff);
        c1.y += hFar1;

        terrainPos.push(
          a0.x, a0.y, a0.z,
          b0.x, b0.y, b0.z,
          c0.x, c0.y, c0.z,
          a1.x, a1.y, a1.z,
          b1.x, b1.y, b1.z,
          c1.x, c1.y, c1.z
        );
        terrainIdx.push(
          tVert, tVert + 1, tVert + 3,
          tVert + 1, tVert + 4, tVert + 3,
          tVert + 1, tVert + 2, tVert + 4,
          tVert + 2, tVert + 5, tVert + 4
        );
        tVert += 6;
      }
    }
    const terrainGeo = new THREE.BufferGeometry();
    terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(terrainPos, 3));
    terrainGeo.setIndex(terrainIdx);
    terrainGeo.computeVertexNormals();
    group.add(new THREE.Mesh(terrainGeo, hillMat));
  }

  // Distant jagged mountain silhouettes ringing the valley
  const mtnGeo = new THREE.ConeGeometry(78, 185, 4);
  mtnGeo.translate(0, 88, 0);
  const mtnMat = new THREE.MeshStandardMaterial({
    color: visuals.mountainColor,
    roughness: 0.95,
    flatShading: true,
  });
  const mtnCount = 26;
  const mtnInst = new THREE.InstancedMesh(mtnGeo, mtnMat, mtnCount);
  const rand = seededRandom(map.seed * 41 + 9);
  const ringRadius = Math.max(maxX - minX, maxZ - minZ, 600) * 0.72 + 260;
  for (let i = 0; i < mtnCount; i++) {
    const a = (i / mtnCount) * Math.PI * 2;
    const dist = ringRadius + rand() * 220;
    dummy.position.set(centerX + Math.cos(a) * dist, minY - 25, centerZ + Math.sin(a) * dist);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.scale.set(0.8 + rand() * 1.4, 0.7 + rand() * 1.45, 0.8 + rand() * 1.4);
    dummy.updateMatrix();
    mtnInst.setMatrixAt(i, dummy.matrix);
  }
  mtnInst.instanceMatrix.needsUpdate = true;
  group.add(mtnInst);

  // 5. Multi-Tier Stylized Trees, Towers & Floating Hot Air Balloons!
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.9 });
  const leafMatA = new THREE.MeshStandardMaterial({ color: visuals.treePrimary, roughness: 0.82, flatShading: true });
  const leafMatB = new THREE.MeshStandardMaterial({ color: visuals.treeSecondary, roughness: 0.82, flatShading: true });

  const treeSpots: Array<{ pos: THREE.Vector3; sc: number; rot: number }> = [];
  const step = lowDetail ? 9 : 5;
  for (let i = 4; i < samples.length - 4; i += step) {
    const s = samples[i];
    for (const side of [-1, 1]) {
      const off = halfW + 6.5 + rand() * 24;
      const p = s.position.clone().addScaledVector(s.right, side * off);
      p.y += (off > halfW + 14 ? Math.sin(i * 0.18 + map.seed + side) * 4 : -0.6);
      treeSpots.push({ pos: p, sc: 0.75 + rand() * 0.95, rot: rand() * Math.PI * 2 });
    }
  }

  if (visuals.sceneryStyle === 'cyber-city' || visuals.sceneryStyle === 'parking') {
    const bGeo = new THREE.BoxGeometry(8, 28, 8);
    bGeo.translate(0, 14, 0);
    const bMat = new THREE.MeshStandardMaterial({
      color: visuals.treePrimary,
      emissive: skyPreset.isNight ? visuals.treeSecondary : '#000000',
      emissiveIntensity: skyPreset.isNight ? 0.28 : 0,
      roughness: 0.55,
    });
    const bInst = new THREE.InstancedMesh(bGeo, bMat, treeSpots.length);
    treeSpots.forEach((sp, i) => {
      dummy.position.copy(sp.pos);
      dummy.rotation.set(0, sp.rot, 0);
      dummy.scale.set(sp.sc, sp.sc * (0.7 + (i % 4) * 0.4), sp.sc);
      dummy.updateMatrix();
      bInst.setMatrixAt(i, dummy.matrix);
    });
    bInst.instanceMatrix.needsUpdate = true;
    group.add(bInst);
  } else {
    // Rich 3-tier Pine / Sakura / Bamboo trees!
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 3.2, 6);
    trunkGeo.translate(0, 1.6, 0);
    const tier1Geo = new THREE.ConeGeometry(2.6, 4.4, 7);
    tier1Geo.translate(0, 4.4, 0);
    const tier2Geo = new THREE.ConeGeometry(2.0, 4.0, 7);
    tier2Geo.translate(0, 7.1, 0);
    const tier3Geo = new THREE.ConeGeometry(1.3, 3.4, 7);
    tier3Geo.translate(0, 9.5, 0);

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
    const t1 = new THREE.InstancedMesh(tier1Geo, leafMatA, treeSpots.length);
    const t2 = new THREE.InstancedMesh(tier2Geo, leafMatB, treeSpots.length);
    const t3 = new THREE.InstancedMesh(tier3Geo, leafMatA, treeSpots.length);

    treeSpots.forEach((sp, i) => {
      dummy.position.copy(sp.pos);
      dummy.rotation.set(0, sp.rot, 0);
      dummy.scale.setScalar(sp.sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      t1.setMatrixAt(i, dummy.matrix);
      t2.setMatrixAt(i, dummy.matrix);
      t3.setMatrixAt(i, dummy.matrix);
    });
    trunks.instanceMatrix.needsUpdate = true;
    t1.instanceMatrix.needsUpdate = true;
    t2.instanceMatrix.needsUpdate = true;
    t3.instanceMatrix.needsUpdate = true;
    group.add(trunks, t1, t2, t3);
  }

  // Hot Air Balloons floating above scenic valleys (iconic drift.kogfu.com touch!)
  if (visuals.hasBalloons) {
    const balloonColors = ['#dc2626', '#f8fafc', '#2563eb', '#f59e0b'];
    for (let b = 0; b < 7; b++) {
      const idx = Math.floor(((b + 0.6) / 7.5) * (samples.length - 1));
      const s = samples[idx];
      const side = b % 2 === 0 ? 1 : -1;
      const bg = new THREE.Group();
      const pos = s.position.clone().addScaledVector(s.right, side * (halfW + 26 + (b % 3) * 16));
      pos.y += 22 + (b % 3) * 10;
      bg.position.copy(pos);

      const env = new THREE.Mesh(
        new THREE.SphereGeometry(6.8, 12, 10),
        new THREE.MeshStandardMaterial({
          color: balloonColors[b % balloonColors.length],
          roughness: 0.7,
          flatShading: true,
        })
      );
      env.scale.set(1, 1.18, 1);
      bg.add(env);

      const stripe = new THREE.Mesh(
        new THREE.SphereGeometry(6.86, 12, 10, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.3),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.7, flatShading: true })
      );
      stripe.scale.set(1, 1.18, 1);
      bg.add(stripe);

      const basket = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 2.4), trunkMat);
      basket.position.y = -10.5;
      bg.add(basket);
      group.add(bg);
    }
  }

  // Start & Finish Gantries
  const makeGantry = (sample: TrackSample, color: string) => {
    const g = new THREE.Group();
    g.position.copy(sample.position);
    g.rotation.y = Math.atan2(sample.tangent.x, sample.tangent.z);
    const postMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.3, roughness: 0.45 });
    const barMat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55 });
    for (const sx of [-halfW - 0.6, halfW + 0.6]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.65, 7.6, 0.65), postMat);
      post.position.set(sx, 3.8, 0);
      g.add(post);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(map.roadWidth + 2.2, 1.35, 0.85), barMat);
    bar.position.set(0, 7.3, 0);
    g.add(bar);
    group.add(g);
  };
  makeGantry(samples[2], '#22c55e');
  makeGantry(samples[samples.length - 3], '#f43f5e');

  // Pace notes helper
  const getPaceNoteAt = (progress: number): PaceNote | null => {
    const currentDist = progress * totalLength;
    for (const h of map.hazards) {
      const hDist = h.t * totalLength;
      const diff = hDist - currentDist;
      if (diff > 5 && diff < 120) {
        return {
          direction: 'hazard',
          label: `${h.label}${h.minSpeedKmh ? ` (${h.minSpeedKmh}+ km/h)` : ''}`,
          distanceM: Math.round(diff),
          severity: 3,
        };
      }
    }

    const startIdx = Math.floor(progress * (samples.length - 1));
    let bestCurv = 0;
    let bestDist = 0;
    for (let i = startIdx + 2; i < Math.min(samples.length - 2, startIdx + 34); i++) {
      const dist = samples[i].distance - currentDist;
      if (dist < 10 || dist > 140) continue;
      if (Math.abs(samples[i].curvature) > Math.abs(bestCurv)) {
        bestCurv = samples[i].curvature;
        bestDist = dist;
      }
    }

    const absC = Math.abs(bestCurv);
    if (absC < 0.0042) return null;
    // In Three.js right-handed coords (+Z forward, -X right), crossY < 0 means curving RIGHT
    const isRight = bestCurv < 0;
    if (absC >= 0.014) {
      return {
        direction: isRight ? 'hairpin-right' : 'hairpin-left',
        label: isRight ? '右髮夾彎' : '左髮夾彎',
        distanceM: Math.round(bestDist),
        severity: 3,
      };
    }
    if (absC >= 0.0085) {
      return {
        direction: isRight ? 'right' : 'left',
        label: isRight ? '右急彎' : '左急彎',
        distanceM: Math.round(bestDist),
        severity: 2,
      };
    }
    return {
      direction: isRight ? 'right' : 'left',
      label: isRight ? '右彎' : '左彎',
      distanceM: Math.round(bestDist),
      severity: 1,
    };
  };

  const dispose = () => {
    skyTex.dispose();
    roadGeo.dispose();
    roadMat.dispose();
    asphaltTex.dispose();
    skirtGeo.dispose();
    skirtMat.dispose();
    railGeo.dispose();
    railMat.dispose();
    postGeo.dispose();
    refGeo.dispose();
    refMat.dispose();
    lampGeo.dispose();
    hillMat.dispose();
    mtnGeo.dispose();
    mtnMat.dispose();
    trunkMat.dispose();
    leafMatA.dispose();
    leafMatB.dispose();
  };

  return {
    group,
    curve,
    samples,
    totalLength,
    roadWidth: map.roadWidth,
    skyColor: skyPreset.sky,
    fogColor: skyPreset.fog,
    isNight: skyPreset.isNight,
    minimapPoints,
    minimapBounds: { minX, maxX, minZ, maxZ },
    getPaceNoteAt,
    dispose,
  };
}
