import { CarConfig } from '../types/game';

/**
 * Centralized 4-Classic Car Registry
 * Drop matching GLB files into `public/models/` to upgrade each car seamlessly from
 * its built-in sculpted PBR silhouette to your downloaded Sketchfab / glTF-Transform GLB.
 */
export const CLASSIC_CARS: CarConfig[] = [
  {
    id: 'ferrari-f40',
    label: 'Ferrari F40',
    name: 'Ferrari F40',
    englishName: '1987 Maranello Twin-Turbo V8',
    tier: 'supercar',
    power: 336,
    stats: { topSpeed: 114, accel: 112, cornering: 110 },
    silhouette: 'ferrari-f40',
    modelPath: '/models/ferrari-f40.glb',
    glbPath: '/models/ferrari-f40.glb',
    paintColor: '#d92b2b',
    defaultColor: '#d92b2b',
    accentColor: '#18181b',
    metalness: 0.55,
    roughness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    targetLength: 4.36,
    unlockRule: {
      type: 'starter',
      description: '經典中置雙渦輪超跑（免費解鎖・支援 /models/ferrari-f40.glb）',
    },
  },
  {
    id: 'porsche-930',
    label: 'Porsche 930 Turbo',
    name: 'Porsche 930 Turbo',
    englishName: '1978 Flat-6 Whale-Tail Widowmaker',
    tier: 'sports',
    power: 326,
    stats: { topSpeed: 110, accel: 109, cornering: 107 },
    silhouette: 'porsche-930',
    modelPath: '/models/porsche-930.glb',
    glbPath: '/models/porsche-930.glb',
    paintColor: '#b8bec6',
    defaultColor: '#b8bec6',
    accentColor: '#111827',
    metalness: 0.8,
    roughness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    targetLength: 4.29,
    unlockRule: {
      type: 'starter',
      description: '經典後置水平對臥渦輪（免費解鎖・支援 /models/porsche-930.glb）',
    },
  },
  {
    id: 'skyline-r32',
    label: 'Nissan Skyline GT-R R32',
    name: 'Nissan Skyline GT-R R32',
    englishName: '1989 RB26DETT ATTESA E-TS Godzilla',
    tier: 'sports',
    power: 330,
    stats: { topSpeed: 111, accel: 110, cornering: 109 },
    silhouette: 'skyline-r32',
    modelPath: '/models/skyline-r32.glb',
    glbPath: '/models/skyline-r32.glb',
    paintColor: '#4a4f55',
    defaultColor: '#4a4f55',
    accentColor: '#dc2626',
    metalness: 0.72,
    roughness: 0.26,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    targetLength: 4.54,
    unlockRule: {
      type: 'starter',
      description: '東瀛戰神 RB26 雙渦輪（免費解鎖・支援 /models/skyline-r32.glb）',
    },
  },
  {
    id: 'bmw-e30-m3',
    label: 'BMW E30 M3',
    name: 'BMW E30 M3',
    englishName: '1988 S14 DTM Homologation Special',
    tier: 'advanced',
    power: 320,
    stats: { topSpeed: 106, accel: 105, cornering: 109 },
    silhouette: 'bmw-e30-m3',
    modelPath: '/models/bmw-e30-m3.glb',
    glbPath: '/models/bmw-e30-m3.glb',
    paintColor: '#f2f3f5',
    defaultColor: '#f2f3f5',
    accentColor: '#2563eb',
    metalness: 0.25,
    roughness: 0.28,
    clearcoat: 1.0,
    clearcoatRoughness: 0.07,
    targetLength: 4.35,
    unlockRule: {
      type: 'starter',
      description: '房車賽傳奇寬體操控王（免費解鎖・支援 /models/bmw-e30-m3.glb）',
    },
  },
  {
    id: 'skyline-kpgc10',
    label: '2000GT-R (KPGC10)',
    name: '2000GT-R (KPGC10)',
    englishName: '1972 S20 DOHC Inline-6 Hakosuka',
    tier: 'sports',
    power: 328,
    stats: { topSpeed: 108, accel: 109, cornering: 111 },
    silhouette: 'skyline-kpgc10',
    modelPath: '/models/skyline-kpgc10.glb',
    glbPath: '/models/skyline-kpgc10.glb',
    paintColor: '#d6dbe0',
    defaultColor: '#d6dbe0',
    accentColor: '#17191d',
    metalness: 0.72,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    targetLength: 4.33,
    unlockRule: {
      type: 'starter',
      description: '初代箱型戰神 52 連勝傳奇・銀白色（免費解鎖・/models/skyline-kpgc10.glb）',
    },
  },
];

export const CARS: CarConfig[] = CLASSIC_CARS;

export const CAR_TIER_LABELS: Record<CarConfig['tier'], string> = {
  entry: '入門',
  advanced: '經典 DTM',
  sports: '經典跑車',
  supercar: '傳說超跑',
  special: '特別',
};

export function getCarById(id: string): CarConfig {
  return CARS.find((c) => c.id === id) ?? CARS[0];
}

/**
 * Resolves a public path like "/models/ferrari-f40.glb" safely for both local dev
 * and subdirectory hosting (e.g. GitHub Pages `/touge-drift-3d/`).
 */
export function resolvePublicAssetUrl(publicPath: string): string {
  const clean = publicPath.replace(/^\/+/, '');
  const base = import.meta.env.BASE_URL || './';
  return base.endsWith('/') ? `${base}${clean}` : `${base}/${clean}`;
}
