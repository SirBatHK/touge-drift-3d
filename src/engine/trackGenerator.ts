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
  minimapPoints: Array<{ x: number; z: number }>;
  minimapBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  getPaceNoteAt: (progress: number) => PaceNote | null;
  dispose: () => void;
}

interface BiomePalette {
  roadColor: string;
  lineColor: string;
  kerbA: string;
  kerbB: string;
  groundColor: string;
  propPrimary: string;
  propSecondary: string;
  propStyle: 'tree' | 'sakura' | 'pillar' | 'tower' | 'palm' | 'rock' | 'lamp' | 'candy' | 'bamboo';
  accentGlow: string;
}

const BIOME_PALETTES: Record<BiomeType, BiomePalette> = {
  'ocean-bridge': { roadColor: '#334155', lineColor: '#f8fafc', kerbA: '#0284c7', kerbB: '#f8fafc', groundColor: '#0369a1', propPrimary: '#e2e8f0', propSecondary: '#38bdf8', propStyle: 'lamp', accentGlow: '#38bdf8' },
  'ancient-temple': { roadColor: '#44403c', lineColor: '#fde68a', kerbA: '#a8a29e', kerbB: '#78716c', groundColor: '#365314', propPrimary: '#a8a29e', propSecondary: '#65a30d', propStyle: 'pillar', accentGlow: '#f59e0b' },
  'sakura': { roadColor: '#334155', lineColor: '#fce7f3', kerbA: '#f472b6', kerbB: '#fff1f2', groundColor: '#3f6212', propPrimary: '#f9a8d4', propSecondary: '#7c2d12', propStyle: 'sakura', accentGlow: '#f472b6' },
  'windmill-meadow': { roadColor: '#475569', lineColor: '#fef9c3', kerbA: '#ef4444', kerbB: '#ffffff', groundColor: '#4d7c0f', propPrimary: '#f8fafc', propSecondary: '#facc15', propStyle: 'tower', accentGlow: '#facc15' },
  'lake-castle': { roadColor: '#3f3f46', lineColor: '#e2e8f0', kerbA: '#94a3b8', kerbB: '#475569', groundColor: '#0f766e', propPrimary: '#cbd5e1', propSecondary: '#475569', propStyle: 'pillar', accentGlow: '#2dd4bf' },
  'christmas-snow': { roadColor: '#334155', lineColor: '#fef08a', kerbA: '#dc2626', kerbB: '#16a34a', groundColor: '#e2e8f0', propPrimary: '#15803d', propSecondary: '#facc15', propStyle: 'tree', accentGlow: '#ef4444' },
  'sky-jump': { roadColor: '#1e293b', lineColor: '#38bdf8', kerbA: '#38bdf8', kerbB: '#ffffff', groundColor: '#bae6fd', propPrimary: '#f8fafc', propSecondary: '#38bdf8', propStyle: 'lamp', accentGlow: '#38bdf8' },
  'starlight-snow': { roadColor: '#1e293b', lineColor: '#c4b5fd', kerbA: '#818cf8', kerbB: '#f8fafc', groundColor: '#cbd5e1', propPrimary: '#e0e7ff', propSecondary: '#6366f1', propStyle: 'tree', accentGlow: '#818cf8' },
  'bamboo-mist': { roadColor: '#292524', lineColor: '#d9f99d', kerbA: '#4d7c0f', kerbB: '#ecfccb', groundColor: '#1a2e05', propPrimary: '#4d7c0f', propSecondary: '#84cc16', propStyle: 'bamboo', accentGlow: '#84cc16' },
  'waterfall': { roadColor: '#334155', lineColor: '#e0f2fe', kerbA: '#0ea5e9', kerbB: '#f8fafc', groundColor: '#14532d', propPrimary: '#166534', propSecondary: '#7dd3fc', propStyle: 'rock', accentGlow: '#38bdf8' },
  'midnight-harbor': { roadColor: '#1e293b', lineColor: '#facc15', kerbA: '#f97316', kerbB: '#f8fafc', groundColor: '#0c4a6e', propPrimary: '#dc2626', propSecondary: '#0284c7', propStyle: 'tower', accentGlow: '#f97316' },
  'moonlit-castle': { roadColor: '#27272a', lineColor: '#e4e4e7', kerbA: '#7c3aed', kerbB: '#e4e4e7', groundColor: '#1e1b4b', propPrimary: '#52525b', propSecondary: '#a855f7', propStyle: 'pillar', accentGlow: '#a855f7' },
  'sunny-coast': { roadColor: '#475569', lineColor: '#fef08a', kerbA: '#fb923c', kerbB: '#ffffff', groundColor: '#0284c7', propPrimary: '#16a34a', propSecondary: '#b45309', propStyle: 'palm', accentGlow: '#fbbf24' },
  'deep-sea': { roadColor: '#0f172a', lineColor: '#22d3ee', kerbA: '#06b6d4', kerbB: '#67e8f9', groundColor: '#083344', propPrimary: '#0891b2', propSecondary: '#f472b6', propStyle: 'pillar', accentGlow: '#22d3ee' },
  'candy-land': { roadColor: '#4c1d95', lineColor: '#fef08a', kerbA: '#f472b6', kerbB: '#ffffff', groundColor: '#fbcfe8', propPrimary: '#ec4899', propSecondary: '#38bdf8', propStyle: 'candy', accentGlow: '#f472b6' },
  'autumn-onsen': { roadColor: '#292524', lineColor: '#fde047', kerbA: '#ea580c', kerbB: '#fef3c7', groundColor: '#7c2d12', propPrimary: '#ea580c', propSecondary: '#dc2626', propStyle: 'sakura', accentGlow: '#fb923c' },
  'sunset-flower': { roadColor: '#3f3f46', lineColor: '#fde68a', kerbA: '#f59e0b', kerbB: '#ffffff', groundColor: '#a16207', propPrimary: '#facc15', propSecondary: '#f97316', propStyle: 'tree', accentGlow: '#f59e0b' },
  'volcano-ash': { roadColor: '#1c1917', lineColor: '#fb923c', kerbA: '#f97316', kerbB: '#292524', groundColor: '#292524', propPrimary: '#44403c', propSecondary: '#ea580c', propStyle: 'rock', accentGlow: '#f97316' },
  'night-park': { roadColor: '#1e1b4b', lineColor: '#f472b6', kerbA: '#ec4899', kerbB: '#38bdf8', groundColor: '#0f172a', propPrimary: '#d946ef', propSecondary: '#facc15', propStyle: 'tower', accentGlow: '#ec4899' },
  'lunar-base': { roadColor: '#334155', lineColor: '#38bdf8', kerbA: '#94a3b8', kerbB: '#38bdf8', groundColor: '#475569', propPrimary: '#94a3b8', propSecondary: '#38bdf8', propStyle: 'rock', accentGlow: '#38bdf8' },
  'coral-maze': { roadColor: '#1e293b', lineColor: '#5eead4', kerbA: '#fb7185', kerbB: '#2dd4bf', groundColor: '#115e59', propPrimary: '#fb7185', propSecondary: '#f97316', propStyle: 'rock', accentGlow: '#2dd4bf' },
  'cliff-jump': { roadColor: '#292524', lineColor: '#facc15', kerbA: '#ef4444', kerbB: '#facc15', groundColor: '#451a03', propPrimary: '#78350f', propSecondary: '#d97706', propStyle: 'rock', accentGlow: '#f59e0b' },
  'neon-cyber': { roadColor: '#0f172a', lineColor: '#22d3ee', kerbA: '#d946ef', kerbB: '#22d3ee', groundColor: '#020617', propPrimary: '#1e1b4b', propSecondary: '#22d3ee', propStyle: 'tower', accentGlow: '#d946ef' },
  'cloud-tea': { roadColor: '#334155', lineColor: '#fef08a', kerbA: '#16a34a', kerbB: '#ffffff', groundColor: '#15803d', propPrimary: '#166534', propSecondary: '#4ade80', propStyle: 'tree', accentGlow: '#4ade80' },
  'aurora-snow': { roadColor: '#1e293b', lineColor: '#34d399', kerbA: '#10b981', kerbB: '#e0f2fe', groundColor: '#cbd5e1', propPrimary: '#0f766e', propSecondary: '#34d399', propStyle: 'tree', accentGlow: '#34d399' },
  'sleepless-city': { roadColor: '#18181b', lineColor: '#fbbf24', kerbA: '#f59e0b', kerbB: '#ffffff', groundColor: '#09090b', propPrimary: '#27272a', propSecondary: '#facc15', propStyle: 'tower', accentGlow: '#fbbf24' },
  'mountain-fort': { roadColor: '#27272a', lineColor: '#fbbf24', kerbA: '#dc2626', kerbB: '#fbbf24', groundColor: '#1c1917', propPrimary: '#b91c1c', propSecondary: '#f59e0b', propStyle: 'lamp', accentGlow: '#f59e0b' },
  'ghost-mountain': { roadColor: '#18181b', lineColor: '#a78bfa', kerbA: '#6d28d9', kerbB: '#e4e4e7', groundColor: '#09090b', propPrimary: '#1e1b4b', propSecondary: '#8b5cf6', propStyle: 'tree', accentGlow: '#a78bfa' },
  'grand-circuit': { roadColor: '#27272a', lineColor: '#ffffff', kerbA: '#ef4444', kerbB: '#ffffff', groundColor: '#15803d', propPrimary: '#e2e8f0', propSecondary: '#ef4444', propStyle: 'lamp', accentGlow: '#ef4444' },
  'red-canyon': { roadColor: '#451a03', lineColor: '#fde047', kerbA: '#ea580c', kerbB: '#fef3c7', groundColor: '#9a3412', propPrimary: '#b45309', propSecondary: '#7c2d12', propStyle: 'rock', accentGlow: '#f97316' },
  'lava-volcano': { roadColor: '#1c1917', lineColor: '#ef4444', kerbA: '#dc2626', kerbB: '#facc15', groundColor: '#991b1b', propPrimary: '#292524', propSecondary: '#ef4444', propStyle: 'rock', accentGlow: '#ef4444' },
  'golden-metro': { roadColor: '#1c1917', lineColor: '#fbbf24', kerbA: '#f59e0b', kerbB: '#fef08a', groundColor: '#292524', propPrimary: '#ca8a04', propSecondary: '#fef08a', propStyle: 'tower', accentGlow: '#fbbf24' },
  'steel-dock': { roadColor: '#27272a', lineColor: '#facc15', kerbA: '#eab308', kerbB: '#18181b', groundColor: '#0f172a', propPrimary: '#334155', propSecondary: '#f97316', propStyle: 'tower', accentGlow: '#facc15' },
  'spiral-tower': { roadColor: '#27272a', lineColor: '#38bdf8', kerbA: '#f43f5e', kerbB: '#f8fafc', groundColor: '#09090b', propPrimary: '#52525b', propSecondary: '#38bdf8', propStyle: 'pillar', accentGlow: '#38bdf8' },
  'akina-touge': { roadColor: '#1f2937', lineColor: '#facc15', kerbA: '#94a3b8', kerbB: '#1f2937', groundColor: '#064e3b', propPrimary: '#14532d', propSecondary: '#facc15', propStyle: 'tree', accentGlow: '#facc15' },
};

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function generateControlPoints(map: MapConfig): THREE.Vector3[] {
  if (map.layoutType === 'custom-points' && map.customPoints && map.customPoints.length >= 6) {
    return map.customPoints.map((p) => new THREE.Vector3(p.x, p.y, p.z));
  }

  const pts: THREE.Vector3[] = [];

  if (map.layoutType === 'spiral-tower') {
    // 14-loop descending spiral parking tower!
    const loops = 14;
    const stepsPerLoop = 10;
    const totalSteps = loops * stepsPerLoop;
    const radius = 58;
    const dropPerLoop = 13.5;
    // Entry straight
    pts.push(new THREE.Vector3(radius, loops * dropPerLoop + 4, -55));
    pts.push(new THREE.Vector3(radius, loops * dropPerLoop + 2, -25));
    for (let i = 0; i <= totalSteps; i++) {
      const theta = (i / stepsPerLoop) * Math.PI * 2;
      const y = (loops - i / stepsPerLoop) * dropPerLoop;
      pts.push(new THREE.Vector3(Math.cos(theta) * radius, y, Math.sin(theta) * radius));
    }
    // Exit ramp
    pts.push(new THREE.Vector3(radius, -3, 35));
    pts.push(new THREE.Vector3(radius, -5, 80));
    return pts;
  }

  if (map.layoutType === 'akina-five-hairpins') {
    // Mount Haruna / Akina-inspired downhill with fast straights + 5 consecutive hairpins!
    let x = 0;
    let y = 165;
    let z = 0;
    pts.push(new THREE.Vector3(x, y, z));
    // Fast opening downhill S-section
    const opener: Array<[number, number, number]> = [
      [0, -4, 90],
      [25, -8, 185],
      [85, -13, 270],
      [60, -18, 365],
      [-20, -24, 445],
      [-80, -30, 530],
      [-45, -36, 625],
      [35, -42, 710],
      [110, -48, 795],
      [140, -54, 895],
    ];
    for (const [ox, oy, oz] of opener) {
      pts.push(new THREE.Vector3(ox, y + oy, oz));
    }
    // 5 consecutive dramatic hairpins!
    let hx = 140;
    let hy = y - 54;
    let hz = 895;
    for (let h = 0; h < 5; h++) {
      const dir = h % 2 === 0 ? -1 : 1;
      pts.push(new THREE.Vector3(hx + dir * 130, hy - 5, hz + 55));
      pts.push(new THREE.Vector3(hx + dir * 215, hy - 11, hz + 95));
      pts.push(new THREE.Vector3(hx + dir * 175, hy - 16, hz + 150));
      hx += dir * 45;
      hy -= 21;
      hz += 185;
      pts.push(new THREE.Vector3(hx, hy, hz));
    }
    // Final high-speed dash to finish
    pts.push(new THREE.Vector3(hx + 70, hy - 5, hz + 110));
    pts.push(new THREE.Vector3(hx + 30, hy - 9, hz + 230));
    pts.push(new THREE.Vector3(hx - 20, hy - 12, hz + 340));
    return pts;
  }

  // Deterministic procedural generator for the other 37 maps
  const rand = seededRandom(map.seed * 7919 + 13);
  const segments = Math.round(34 * map.lengthScale);
  let x = 0;
  let y = map.layoutType === 'cliff-downhill' ? 140 : 20;
  let z = 0;
  let heading = 0;

  pts.push(new THREE.Vector3(x, y, z));
  // Straight launch pad
  z += 75;
  pts.push(new THREE.Vector3(x, y, z));

  for (let i = 0; i < segments; i++) {
    const progress = i / segments;
    let stepLen = 78 + rand() * 34;
    let deltaAngle = 0;

    if (map.layoutType === 'coastal-sweep') {
      deltaAngle = Math.sin(progress * Math.PI * 5 + map.seed) * 0.42 * map.turnIntensity;
      stepLen = 92 + rand() * 28;
    } else if (map.layoutType === 'hairpins') {
      if (i % 5 === 2) {
        deltaAngle = (i % 10 === 2 ? 1 : -1) * (1.28 + rand() * 0.32);
        stepLen = 64;
      } else {
        deltaAngle = (rand() - 0.5) * 0.55 * map.turnIntensity;
      }
    } else if (map.layoutType === 'technical-maze') {
      const sign = rand() > 0.5 ? 1 : -1;
      deltaAngle = sign * (0.45 + rand() * 0.72) * map.turnIntensity;
      stepLen = 66 + rand() * 24;
    } else if (map.layoutType === 'circuit') {
      deltaAngle = (0.32 + Math.sin(i * 0.75) * 0.48) * map.turnIntensity;
      stepLen = 84 + rand() * 22;
    } else if (map.layoutType === 'cliff-downhill') {
      deltaAngle = (rand() - 0.5) * 0.85 * map.turnIntensity;
      stepLen = 82 + rand() * 26;
    } else {
      // flowing
      deltaAngle = (Math.sin(i * 0.62 + map.seed) * 0.55 + (rand() - 0.5) * 0.35) * map.turnIntensity;
    }

    // Clamp heading drift slightly so non-circuit tracks don't self-intersect wildly
    heading += deltaAngle;
    if (map.layoutType !== 'circuit' && Math.abs(heading) > 1.75) {
      heading *= 0.68;
    }

    x += Math.sin(heading) * stepLen;
    z += Math.cos(heading) * stepLen;

    if (map.layoutType === 'cliff-downhill') {
      y -= (3.2 + rand() * 2.4) * map.elevationScale;
    } else {
      y += Math.sin(progress * Math.PI * 4 + map.seed) * 5.2 * map.elevationScale;
      y = Math.max(4, y);
    }

    pts.push(new THREE.Vector3(x, y, z));
  }

  // Final finish straight
  x += Math.sin(heading) * 90;
  z += Math.cos(heading) * 90;
  pts.push(new THREE.Vector3(x, y, z));
  return pts;
}

function makeAsphaltTexture(palette: BiomePalette): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = palette.roadColor;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle asphalt grain
  for (let i = 0; i < 1400; i++) {
    const x = (i * 197) % 512;
    const y = (i * 353) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(x, y, 3, 3);
  }

  // Kerb strips left & right
  const kerbW = 34;
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? palette.kerbA : palette.kerbB;
    ctx.fillRect(0, y, kerbW, 64);
    ctx.fillRect(512 - kerbW, y, kerbW, 64);
  }

  // Edge solid white lines
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(kerbW + 8, 0, 8, 512);
  ctx.fillRect(512 - kerbW - 16, 0, 8, 512);

  // Center dashed / double line
  ctx.fillStyle = palette.lineColor;
  for (let y = 0; y < 512; y += 64) {
    ctx.fillRect(251, y + 8, 10, 36);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function getSkyAndLightPreset(timeOfDay: TimeOfDay, mapDefault: Exclude<TimeOfDay, 'default'>) {
  const effective = timeOfDay === 'default' ? mapDefault : timeOfDay;
  if (effective === 'morning') {
    return {
      sky: new THREE.Color('#38bdf8'),
      fog: new THREE.Color('#7dd3fc'),
      sunColor: '#fffbeb',
      sunIntensity: 1.55,
      hemiSky: '#bae6fd',
      hemiGround: '#334155',
      hemiIntensity: 0.9,
      isNight: false,
    };
  }
  if (effective === 'evening') {
    return {
      sky: new THREE.Color('#c2410c'),
      fog: new THREE.Color('#7c2d12'),
      sunColor: '#fdba74',
      sunIntensity: 1.4,
      hemiSky: '#fb923c',
      hemiGround: '#1e1b4b',
      hemiIntensity: 0.75,
      isNight: false,
    };
  }
  return {
    sky: new THREE.Color('#090b18'),
    fog: new THREE.Color('#0f1224'),
    sunColor: '#93c5fd',
    sunIntensity: 0.85,
    hemiSky: '#3b82f6',
    hemiGround: '#0f172a',
    hemiIntensity: 0.65,
    isNight: true,
  };
}

export function buildTrack(
  map: MapConfig,
  direction: TrackDirection,
  timeOfDay: TimeOfDay,
  lowDetail = false
): BuiltTrack {
  const group = new THREE.Group();
  const palette = BIOME_PALETTES[map.biome] ?? BIOME_PALETTES['akina-touge'];
  const skyPreset = getSkyAndLightPreset(timeOfDay, map.defaultTime);

  const rawPoints = generateControlPoints(map);
  const orderedPoints = direction === 'reverse' && map.bidirectional ? [...rawPoints].reverse() : rawPoints;

  const curve = new THREE.CatmullRomCurve3(orderedPoints, false, 'catmullrom', 0.45);
  const totalLength = curve.getLength();
  const sampleCount = Math.min(900, Math.max(240, Math.round(totalLength / 4.5)));

  const samples: TrackSample[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= sampleCount; i++) {
    const u = i / sampleCount;
    const position = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    if (right.lengthSq() < 0.001) right.set(1, 0, 0);
    samples.push({
      position,
      tangent,
      right,
      curvature: 0,
      distance: u * totalLength,
    });
  }

  // Compute signed curvature for pace notes & AI cornering
  for (let i = 1; i < samples.length - 1; i++) {
    const prev = samples[i - 1].tangent;
    const next = samples[i + 1].tangent;
    const crossY = prev.z * next.x - prev.x * next.z; // + when turning right
    const ds = Math.max(0.1, samples[i + 1].distance - samples[i - 1].distance);
    samples[i].curvature = crossY / ds;
  }

  // Build road ribbon geometry
  const halfW = map.roadWidth * 0.5;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const leftPt = s.position.clone().addScaledVector(s.right, -halfW);
    const rightPt = s.position.clone().addScaledVector(s.right, halfW);

    positions.push(leftPt.x, leftPt.y, leftPt.z);
    positions.push(rightPt.x, rightPt.y, rightPt.z);

    normals.push(0, 1, 0, 0, 1, 0);

    const vCoord = s.distance / 14;
    uvs.push(0, vCoord, 1, vCoord);

    if (i < samples.length - 1) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  roadGeo.setIndex(indices);

  const asphaltTex = makeAsphaltTexture(palette);
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.78,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Build guardrails along both edges (skip narrow-trestle zones)
  const railPos: number[] = [];
  const railNorm: number[] = [];
  const railIdx: number[] = [];
  const railH = 1.05;
  let rVert = 0;

  for (const side of [-1, 1]) {
    for (let i = 0; i < samples.length - 1; i++) {
      const u = i / (samples.length - 1);
      const isUnrailed = map.hazards.some(
        (h) => h.type === 'narrow-trestle' && Math.abs(h.t - u) < 0.03
      );
      if (isUnrailed) continue;

      const s0 = samples[i];
      const s1 = samples[i + 1];
      const p0 = s0.position.clone().addScaledVector(s0.right, side * (halfW + 0.2));
      const p1 = s1.position.clone().addScaledVector(s1.right, side * (halfW + 0.2));

      railPos.push(
        p0.x, p0.y, p0.z,
        p0.x, p0.y + railH, p0.z,
        p1.x, p1.y, p1.z,
        p1.x, p1.y + railH, p1.z
      );
      const nx = -side * s0.right.x;
      const nz = -side * s0.right.z;
      for (let k = 0; k < 4; k++) railNorm.push(nx, 0.2, nz);

      railIdx.push(rVert, rVert + 2, rVert + 1, rVert + 1, rVert + 2, rVert + 3);
      rVert += 4;
    }
  }

  const railGeo = new THREE.BufferGeometry();
  railGeo.setAttribute('position', new THREE.Float32BufferAttribute(railPos, 3));
  railGeo.setAttribute('normal', new THREE.Float32BufferAttribute(railNorm, 3));
  railGeo.setIndex(railIdx);

  const railMat = new THREE.MeshStandardMaterial({
    color: skyPreset.isNight ? palette.accentGlow : '#e2e8f0',
    emissive: skyPreset.isNight ? palette.accentGlow : '#000000',
    emissiveIntensity: skyPreset.isNight ? 0.45 : 0,
    roughness: 0.45,
    metalness: 0.4,
    side: THREE.DoubleSide,
  });
  group.add(new THREE.Mesh(railGeo, railMat));

  // Start & Finish Gantries
  const makeGantry = (sample: TrackSample, color: string) => {
    const g = new THREE.Group();
    g.position.copy(sample.position);
    const angle = Math.atan2(sample.tangent.x, sample.tangent.z);
    g.rotation.y = angle;
    const postMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.4, roughness: 0.4 });
    const barMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.7,
    });
    for (const sx of [-halfW - 0.6, halfW + 0.6]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.7, 7.5, 0.7), postMat);
      post.position.set(sx, 3.75, 0);
      g.add(post);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(map.roadWidth + 2.2, 1.4, 0.9), barMat);
    bar.position.set(0, 7.2, 0);
    g.add(bar);
    group.add(g);
  };
  makeGantry(samples[2], '#22c55e');
  makeGantry(samples[samples.length - 3], '#f43f5e');

  // Ground / ocean / canyon plane below lowest point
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
    if (i % 4 === 0 || i === samples.length - 1) {
      minimapPoints.push({ x: p.x, z: p.z });
    }
  }

  const groundPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(6000, 6000),
    new THREE.MeshStandardMaterial({
      color: palette.groundColor,
      roughness: 0.92,
      metalness: map.biome === 'ocean-bridge' || map.biome === 'sunny-coast' ? 0.35 : 0.05,
    })
  );
  groundPlane.rotation.x = -Math.PI / 2;
  groundPlane.position.set((minX + maxX) * 0.5, minY - 12, (minZ + maxZ) * 0.5);
  group.add(groundPlane);

  // Instanced Biome Props along both sides of the road
  const propStep = lowDetail ? 14 : 7;
  const propMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  const rand = seededRandom(map.seed * 31 + 7);

  for (let i = 4; i < samples.length - 4; i += propStep) {
    const s = samples[i];
    for (const side of [-1, 1]) {
      const offset = halfW + 4.5 + rand() * 8;
      dummy.position.copy(s.position).addScaledVector(s.right, side * offset);
      dummy.position.y -= 0.4;
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      const sc = 0.8 + rand() * 0.85;
      dummy.scale.set(sc, sc * (0.9 + rand() * 0.6), sc);
      dummy.updateMatrix();
      propMatrices.push(dummy.matrix.clone());
    }
  }

  let propGeo: THREE.BufferGeometry;
  if (palette.propStyle === 'tree' || palette.propStyle === 'sakura') {
    propGeo = new THREE.ConeGeometry(2.6, 8.5, 6);
    propGeo.translate(0, 4.25, 0);
  } else if (palette.propStyle === 'tower') {
    propGeo = new THREE.BoxGeometry(5.5, 22, 5.5);
    propGeo.translate(0, 11, 0);
  } else if (palette.propStyle === 'pillar' || palette.propStyle === 'bamboo') {
    propGeo = new THREE.CylinderGeometry(0.65, 0.8, 12, 7);
    propGeo.translate(0, 6, 0);
  } else if (palette.propStyle === 'rock') {
    propGeo = new THREE.DodecahedronGeometry(3.2, 0);
    propGeo.translate(0, 2.2, 0);
  } else if (palette.propStyle === 'candy') {
    propGeo = new THREE.SphereGeometry(2.8, 10, 8);
    propGeo.translate(0, 3.8, 0);
  } else {
    propGeo = new THREE.CylinderGeometry(0.3, 0.45, 7.5, 6);
    propGeo.translate(0, 3.75, 0);
  }

  const propMat = new THREE.MeshStandardMaterial({
    color: palette.propPrimary,
    emissive: skyPreset.isNight && (palette.propStyle === 'tower' || palette.propStyle === 'lamp')
      ? palette.accentGlow
      : '#000000',
    emissiveIntensity: skyPreset.isNight ? 0.35 : 0,
    roughness: 0.72,
  });

  const instancedProps = new THREE.InstancedMesh(propGeo, propMat, propMatrices.length);
  propMatrices.forEach((mat, idx) => instancedProps.setMatrixAt(idx, mat));
  instancedProps.instanceMatrix.needsUpdate = true;
  group.add(instancedProps);

  // Hazard markers (glowing arches / warning chevrons)
  for (const h of map.hazards) {
    const idx = Math.min(samples.length - 1, Math.max(0, Math.floor(h.t * (samples.length - 1))));
    const s = samples[idx];
    const warn = new THREE.Mesh(
      new THREE.TorusGeometry(halfW * 0.85, 0.32, 8, 24, Math.PI),
      new THREE.MeshStandardMaterial({
        color: '#facc15',
        emissive: '#f59e0b',
        emissiveIntensity: 0.9,
      })
    );
    warn.position.copy(s.position);
    warn.rotation.y = Math.atan2(s.tangent.x, s.tangent.z) + Math.PI / 2;
    group.add(warn);
  }

  // Pace Note helper: scan 15m to 130m ahead for sharpest upcoming turn or hazard
  const getPaceNoteAt = (progress: number): PaceNote | null => {
    const currentDist = progress * totalLength;
    // Check upcoming hazard first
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
    for (let i = startIdx + 2; i < Math.min(samples.length - 2, startIdx + 32); i++) {
      const dist = samples[i].distance - currentDist;
      if (dist < 10 || dist > 135) continue;
      if (Math.abs(samples[i].curvature) > Math.abs(bestCurv)) {
        bestCurv = samples[i].curvature;
        bestDist = dist;
      }
    }

    const absC = Math.abs(bestCurv);
    if (absC < 0.0045) return null;
    const isRight = bestCurv > 0;
    if (absC >= 0.015) {
      return {
        direction: isRight ? 'hairpin-right' : 'hairpin-left',
        label: isRight ? '右髮夾彎' : '左髮夾彎',
        distanceM: Math.round(bestDist),
        severity: 3,
      };
    }
    if (absC >= 0.009) {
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
    roadGeo.dispose();
    roadMat.dispose();
    asphaltTex.dispose();
    railGeo.dispose();
    railMat.dispose();
    propGeo.dispose();
    propMat.dispose();
  };

  return {
    group,
    curve,
    samples,
    totalLength,
    roadWidth: map.roadWidth,
    skyColor: skyPreset.sky,
    fogColor: skyPreset.fog,
    minimapPoints,
    minimapBounds: { minX, maxX, minZ, maxZ },
    getPaceNoteAt,
    dispose,
  };
}
