import { Difficulty, MapConfig } from '../types/game';
import { HARUNA_FALLBACK_3D, TUEN_MUN_FALLBACK_3D } from './osmFallback';

/**
 * Curated 3 Signature Tracks:
 * 1. 天橋陣 (Viaduct Bridge — classic sunset coastal overpass)
 * 2. 榛名山 (Mount Haruna — real OpenStreetMap Gunma Route 33 downhill + 5 hairpins)
 * 3. 屯門公路 (Hong Kong Tuen Mun Road — real OpenStreetMap Route 9 coastal expressway)
 */
export const BUILTIN_MAPS: MapConfig[] = [
  {
    id: 'tianqiaozhen',
    name: '天橋陣',
    subtitle: '跨海高架天橋與日落海灣大彎，經典高速甩尾起點',
    difficulty: 'easy',
    biome: 'ocean-bridge',
    bidirectional: true,
    defaultTime: 'evening',
    roadWidth: 18,
    targetTimeSec: 86,
    wrTimeSec: 74.28,
    wrHolder: '阿海_86',
    layoutType: 'coastal-sweep',
    seed: 101,
    lengthScale: 1.0,
    elevationScale: 0.35,
    turnIntensity: 0.65,
    hazards: [
      { t: 0.46, type: 'broken-bridge', label: '斷橋飛躍捷徑', minSpeedKmh: 120 },
    ],
  },
  {
    id: 'haruna',
    name: '榛名山',
    subtitle: `OpenStreetMap 真實群馬縣道 33 號（約 ${HARUNA_FALLBACK_3D.realLengthKm} km）・經典下坡五連髮夾彎`,
    difficulty: 'expert',
    biome: 'akina-touge',
    bidirectional: true,
    defaultTime: 'night',
    roadWidth: 14.2,
    targetTimeSec: 128,
    wrTimeSec: 108.5,
    wrHolder: '藤原拓海',
    goldDropHint: 'OSM 真實數據・金色機率高',
    layoutType: 'custom-points',
    seed: 410,
    lengthScale: 1.0,
    elevationScale: 1.0,
    turnIntensity: 1.0,
    hazards: [
      { t: 0.56, type: 'narrow-trestle', label: '五連髮夾排水溝路段' },
    ],
    customPoints: HARUNA_FALLBACK_3D.points,
  },
  {
    id: 'tuen-mun-road',
    name: '屯門公路',
    subtitle: `OpenStreetMap 真實香港 9 號幹線（汀九→深井→青龍頭→大欖→小欖，約 ${TUEN_MUN_FALLBACK_3D.realLengthKm} km）`,
    difficulty: 'hard',
    biome: 'sunny-coast',
    bidirectional: true,
    defaultTime: 'evening',
    roadWidth: 18.5,
    targetTimeSec: 112,
    wrTimeSec: 94.2,
    wrHolder: '屯公車神',
    goldDropHint: 'OSM 真實數據・香港沿海高速',
    layoutType: 'custom-points',
    seed: 852,
    lengthScale: 1.0,
    elevationScale: 1.0,
    turnIntensity: 1.0,
    hazards: [
      { t: 0.52, type: 'construction', label: '大欖轉車站彎道區' },
    ],
    customPoints: TUEN_MUN_FALLBACK_3D.points,
  },
];

export const DIFFICULTY_META: Record<
  Difficulty,
  { label: string; color: string; badgeBg: string; rewardMult: number; goldPartChance: number }
> = {
  easy: {
    label: '簡單',
    color: '#4ade80',
    badgeBg: 'rgba(34,197,94,0.18)',
    rewardMult: 1.0,
    goldPartChance: 0.08,
  },
  normal: {
    label: '普通',
    color: '#38bdf8',
    badgeBg: 'rgba(56,189,248,0.18)',
    rewardMult: 1.25,
    goldPartChance: 0.14,
  },
  hard: {
    label: '困難',
    color: '#fb923c',
    badgeBg: 'rgba(251,146,60,0.2)',
    rewardMult: 1.55,
    goldPartChance: 0.24,
  },
  expert: {
    label: '專家',
    color: '#f43f5e',
    badgeBg: 'rgba(244,63,94,0.22)',
    rewardMult: 2.0,
    goldPartChance: 0.36,
  },
};

export function getTotalTrackCount(maps: MapConfig[]): number {
  return maps.reduce((sum, m) => sum + (m.bidirectional ? 2 : 1), 0);
}

/**
 * Validates and parses a user-supplied custom map JSON so players can easily
 * add more Hong Kong / Japan touge roads later.
 */
export function parseCustomMapJSON(raw: string): MapConfig {
  const obj = JSON.parse(raw);
  if (!obj || typeof obj.name !== 'string' || !Array.isArray(obj.customPoints) || obj.customPoints.length < 6) {
    throw new Error('自訂地圖 JSON 必須包含 name 與至少 6 個 customPoints ({x, y, z}) 座標點');
  }
  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim().replace(/[^a-zA-Z0-9_-]/g, '')
      : `custom_${Date.now()}`;
  return {
    id,
    name: obj.name.trim(),
    subtitle: typeof obj.subtitle === 'string' ? obj.subtitle : '玩家自訂山道賽道',
    difficulty: ['easy', 'normal', 'hard', 'expert'].includes(obj.difficulty) ? obj.difficulty : 'hard',
    biome: obj.biome || 'akina-touge',
    bidirectional: obj.bidirectional !== false,
    defaultTime: ['morning', 'evening', 'night'].includes(obj.defaultTime) ? obj.defaultTime : 'night',
    roadWidth: typeof obj.roadWidth === 'number' ? Math.max(11, Math.min(24, obj.roadWidth)) : 15,
    targetTimeSec: typeof obj.targetTimeSec === 'number' ? obj.targetTimeSec : 90,
    wrTimeSec: typeof obj.wrTimeSec === 'number' ? obj.wrTimeSec : 78,
    wrHolder: typeof obj.wrHolder === 'string' ? obj.wrHolder : '自訂作者',
    layoutType: 'custom-points',
    seed: 999,
    lengthScale: 1,
    elevationScale: 1,
    turnIntensity: 1,
    hazards: Array.isArray(obj.hazards) ? obj.hazards : [],
    customPoints: obj.customPoints.map((p: { x: number; y: number; z: number }) => ({
      x: Number(p.x) || 0,
      y: Number(p.y) || 0,
      z: Number(p.z) || 0,
    })),
  };
}
