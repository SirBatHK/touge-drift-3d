import { Vec3Point } from '../types/game';

export interface GpsPoint {
  lat: number;
  lon: number;
  ele: number; // meters
}

export interface OsmTrackPreset {
  id: 'haruna' | 'tuen-mun-road';
  name: string;
  overpassQuery: string;
  startLat: number;
  startLon: number;
  endLat: number;
  endLon: number;
  /** Target spacing in meters between resampled 3D spline control points */
  sampleStepM: number;
  /** Horizontal scale factor (1.0 = true 1:1 meters; e.g. 0.55 makes a 9km highway ~5km arcade pace) */
  horizontalScale: number;
  /** Vertical elevation exaggeration / scale */
  elevationScale: number;
  /** Fallback start/end elevation if elevation API is unavailable */
  startEleM: number;
  endEleM: number;
}

export const OSM_PRESETS: Record<'haruna' | 'tuen-mun-road', OsmTrackPreset> = {
  haruna: {
    id: 'haruna',
    name: '榛名山（群馬縣道33號）',
    // Gunma Prefectural Route 33 (Lake Haruna down through the 5 hairpins toward Ikaho)
    overpassQuery:
      '[out:json][timeout:25];way["highway"~"secondary|primary|tertiary"]["ref"~"33"](36.470,138.872,36.498,138.918);(._;>;);out body;',
    startLat: 36.4732,
    startLon: 138.8772,
    endLat: 36.4958,
    endLon: 138.9128,
    sampleStepM: 32,
    horizontalScale: 0.72,
    elevationScale: 0.48,
    startEleM: 1100,
    endEleM: 720,
  },
  'tuen-mun-road': {
    id: 'tuen-mun-road',
    name: '屯門公路（香港9號幹線）',
    // Hong Kong Tuen Mun Road westbound (Ting Kau -> Sham Tseng -> Tsing Lung Tau -> Tai Lam -> Siu Lam)
    overpassQuery:
      '[out:json][timeout:25];way["highway"~"trunk|motorway|primary"]["name:en"~"Tuen Mun Road",i](22.356,113.972,22.390,114.108);(._;>;);out body;',
    startLat: 22.3708,
    startLon: 114.0845,
    endLat: 22.3688,
    endLon: 113.9985,
    sampleStepM: 38,
    horizontalScale: 0.46,
    elevationScale: 0.65,
    startEleM: 48,
    endEleM: 22,
  },
};

export interface BakedOsmTrackData {
  id: string;
  source: 'osm-overpass' | 'osm-baked' | 'osm-fallback';
  fetchedAt: string;
  nodeCount: number;
  realLengthKm: number;
  points: Vec3Point[];
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Converts a sequence of WGS84 GPS coordinates into smooth, uniformly-spaced
 * Three.js 3D coordinates (meters), rotated so the start tangent faces +Z!
 */
export function gpsTo3DTrackPoints(
  gps: GpsPoint[],
  sampleStepM = 32,
  horizontalScale = 1.0,
  elevationScale = 0.5
): { points: Vec3Point[]; realLengthKm: number } {
  if (gps.length < 4) return { points: [], realLengthKm: 0 };

  const originLat = gps[0].lat;
  const originLon = gps[0].lon;
  const cosLat = Math.cos((originLat * Math.PI) / 180);
  const metersPerDegLat = 111320;
  const metersPerDegLon = 111320 * cosLat;

  // Compute raw local meters & minimum elevation
  let minEle = Infinity;
  let totalRealMeters = 0;
  const raw: Vec3Point[] = [];

  for (let i = 0; i < gps.length; i++) {
    const p = gps[i];
    if (p.ele < minEle) minEle = p.ele;
    if (i > 0) {
      totalRealMeters += haversineMeters(gps[i - 1].lat, gps[i - 1].lon, p.lat, p.lon);
    }
    const eastM = (p.lon - originLon) * metersPerDegLon * horizontalScale;
    const northM = (p.lat - originLat) * metersPerDegLat * horizontalScale;
    // In Three.js (+Z forward, -X right), map East -> -X, North -> +Z so compass handedness stays true!
    raw.push({ x: -eastM, y: p.ele, z: northM });
  }

  // Shift elevation so lowest point sits nicely above water plane (~y = 14)
  for (const pt of raw) {
    pt.y = 14 + (pt.y - minEle) * elevationScale;
  }

  // Rotate horizontally so initial segment points cleanly along +Z
  const dx0 = raw[Math.min(2, raw.length - 1)].x - raw[0].x;
  const dz0 = raw[Math.min(2, raw.length - 1)].z - raw[0].z;
  const startHeading = Math.atan2(dx0, dz0);
  const cosR = Math.cos(-startHeading);
  const sinR = Math.sin(-startHeading);

  const rotated: Vec3Point[] = raw.map((pt) => ({
    x: pt.x * cosR - pt.z * sinR,
    y: pt.y,
    z: pt.x * sinR + pt.z * cosR,
  }));

  // Uniform arc-length resampling so spline speed & curvature are buttery smooth
  const cumDist: number[] = [0];
  for (let i = 1; i < rotated.length; i++) {
    const d = Math.hypot(
      rotated[i].x - rotated[i - 1].x,
      rotated[i].y - rotated[i - 1].y,
      rotated[i].z - rotated[i - 1].z
    );
    cumDist.push(cumDist[i - 1] + d);
  }
  const totalScaled = cumDist[cumDist.length - 1];
  const count = Math.max(24, Math.min(220, Math.round(totalScaled / sampleStepM)));
  const resampled: Vec3Point[] = [];

  let seg = 0;
  for (let k = 0; k <= count; k++) {
    const targetD = (k / count) * totalScaled;
    while (seg < cumDist.length - 2 && cumDist[seg + 1] < targetD) seg++;
    const d0 = cumDist[seg];
    const d1 = cumDist[seg + 1];
    const f = d1 > d0 ? (targetD - d0) / (d1 - d0) : 0;
    const a = rotated[seg];
    const b = rotated[seg + 1];
    resampled.push({
      x: Number((a.x + (b.x - a.x) * f).toFixed(2)),
      y: Number((a.y + (b.y - a.y) * f).toFixed(2)),
      z: Number((a.z + (b.z - a.z) * f).toFixed(2)),
    });
  }

  return {
    points: resampled,
    realLengthKm: Number((totalRealMeters / 1000).toFixed(2)),
  };
}

interface OverpassResponse {
  elements: Array<
    | { type: 'node'; id: number; lat: number; lon: number }
    | { type: 'way'; id: number; nodes: number[]; tags?: Record<string, string> }
  >;
}

/**
 * Extracts a single clean continuous road centerline from an Overpass JSON graph
 * using Dijkstra shortest path from start GPS to end GPS while respecting oneway tags.
 */
export function extractPathFromOverpassJson(
  data: OverpassResponse,
  preset: OsmTrackPreset
): GpsPoint[] {
  const nodes = new Map<number, { lat: number; lon: number }>();
  const adj = new Map<number, Array<{ to: number; w: number }>>();

  for (const el of data.elements) {
    if (el.type === 'node') {
      nodes.set(el.id, { lat: el.lat, lon: el.lon });
    }
  }

  const addEdge = (a: number, b: number) => {
    const na = nodes.get(a);
    const nb = nodes.get(b);
    if (!na || !nb) return;
    const w = haversineMeters(na.lat, na.lon, nb.lat, nb.lon);
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a)!.push({ to: b, w });
  };

  for (const el of data.elements) {
    if (el.type !== 'way' || !Array.isArray(el.nodes) || el.nodes.length < 2) continue;
    const oneway = el.tags?.oneway;
    const forward = oneway !== '-1';
    const backward = oneway !== 'yes' && oneway !== '1' && oneway !== 'true';
    for (let i = 0; i < el.nodes.length - 1; i++) {
      if (forward) addEdge(el.nodes[i], el.nodes[i + 1]);
      if (backward) addEdge(el.nodes[i + 1], el.nodes[i]);
    }
  }

  if (adj.size < 10) return [];

  // Find closest graph node to start and end coordinates
  let startId = -1;
  let endId = -1;
  let bestStart = Infinity;
  let bestEnd = Infinity;
  for (const id of adj.keys()) {
    const n = nodes.get(id);
    if (!n) continue;
    const ds = haversineMeters(n.lat, n.lon, preset.startLat, preset.startLon);
    const de = haversineMeters(n.lat, n.lon, preset.endLat, preset.endLon);
    if (ds < bestStart) {
      bestStart = ds;
      startId = id;
    }
    if (de < bestEnd) {
      bestEnd = de;
      endId = id;
    }
  }
  if (startId === -1 || endId === -1 || startId === endId) return [];

  // Dijkstra shortest path on road graph
  const dist = new Map<number, number>([[startId, 0]]);
  const prev = new Map<number, number>();
  const visited = new Set<number>();

  while (true) {
    let u = -1;
    let bestD = Infinity;
    for (const [id, d] of dist.entries()) {
      if (!visited.has(id) && d < bestD) {
        bestD = d;
        u = id;
      }
    }
    if (u === -1 || u === endId) break;
    visited.add(u);
    for (const edge of adj.get(u) ?? []) {
      const alt = bestD + edge.w;
      if (alt < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, alt);
        prev.set(edge.to, u);
      }
    }
  }

  if (!prev.has(endId)) return [];

  const pathIds: number[] = [];
  let cur: number | undefined = endId;
  while (cur !== undefined) {
    pathIds.push(cur);
    cur = prev.get(cur);
  }
  pathIds.reverse();

  return pathIds.map((id, idx) => {
    const n = nodes.get(id)!;
    const frac = idx / Math.max(1, pathIds.length - 1);
    const ele = preset.startEleM + (preset.endEleM - preset.startEleM) * frac;
    return { lat: n.lat, lon: n.lon, ele };
  });
}

const OSM_CACHE_PREFIX = 'touge_osm_track_v1_';

export function getCachedOsmTrack(id: string): BakedOsmTrackData | null {
  try {
    const raw = localStorage.getItem(OSM_CACHE_PREFIX + id);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BakedOsmTrackData;
    return Array.isArray(parsed.points) && parsed.points.length >= 16 ? parsed : null;
  } catch {
    return null;
  }
}

let osmManifestPromise: Promise<Set<string>> | null = null;
function getBakedOsmSet(): Promise<Set<string>> {
  if (!osmManifestPromise) {
    osmManifestPromise = fetch('./maps/osm/manifest.json')
      .then((res) => (res.ok ? res.json() : { baked: [] }))
      .then((d: { baked?: string[] }) => new Set(Array.isArray(d.baked) ? d.baked : []))
      .catch(() => new Set<string>());
  }
  return osmManifestPromise;
}

/** Loads baked build-time OSM JSON (`./maps/osm/<id>.json`) if available on GitHub Pages */
export async function loadBakedOsmTrack(id: 'haruna' | 'tuen-mun-road'): Promise<BakedOsmTrackData | null> {
  const cached = getCachedOsmTrack(id);
  if (cached) return cached;
  try {
    const avail = await getBakedOsmSet();
    if (!avail.has(id)) return null;
    const res = await fetch(`./maps/osm/${id}.json`);
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('text/html')) return null;
    const data = (await res.json()) as BakedOsmTrackData;
    if (Array.isArray(data.points) && data.points.length >= 16) {
      return data;
    }
  } catch {
    // Fallback to bundled GPS trace
  }
  return null;
}

/**
 * Live client-side OpenStreetMap Overpass API + Open-Meteo Elevation fetcher!
 * Runs directly in the player's browser, extracts the real OSM carriageway via Dijkstra,
 * enriches with real elevation, and caches in localStorage.
 */
export async function fetchLiveOsmTrack(id: 'haruna' | 'tuen-mun-road'): Promise<BakedOsmTrackData> {
  const preset = OSM_PRESETS[id];
  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];

  let overpassData: OverpassResponse | null = null;
  let lastErr = '無法連線至 OpenStreetMap Overpass API';

  for (const ep of endpoints) {
    try {
      const res = await fetch(`${ep}?data=${encodeURIComponent(preset.overpassQuery)}`);
      if (!res.ok) {
        lastErr = `Overpass HTTP ${res.status}`;
        continue;
      }
      overpassData = (await res.json()) as OverpassResponse;
      if (overpassData?.elements?.length) break;
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
    }
  }

  if (!overpassData || !overpassData.elements?.length) {
    throw new Error(`OpenStreetMap 抓取失敗：${lastErr}`);
  }

  const gpsPath = extractPathFromOverpassJson(overpassData, preset);
  if (gpsPath.length < 15) {
    throw new Error('OSM 路線節點不足，無法拼接完整車道');
  }

  // Enrich with real elevation from Open-Meteo Elevation API (free, CORS-enabled, <= 90 pts per batch)
  try {
    const stride = Math.max(1, Math.ceil(gpsPath.length / 80));
    const sampled = gpsPath.filter((_, i) => i % stride === 0 || i === gpsPath.length - 1);
    const lats = sampled.map((p) => p.lat.toFixed(5)).join(',');
    const lons = sampled.map((p) => p.lon.toFixed(5)).join(',');
    const eleRes = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`);
    if (eleRes.ok) {
      const eleJson = (await eleRes.json()) as { elevation?: number[] };
      if (Array.isArray(eleJson.elevation) && eleJson.elevation.length === sampled.length) {
        for (let i = 0; i < gpsPath.length; i++) {
          const sIdx = Math.min(sampled.length - 1, Math.round(i / stride));
          const val = eleJson.elevation[sIdx];
          if (typeof val === 'number' && !Number.isNaN(val)) {
            gpsPath[i].ele = val;
          }
        }
      }
    }
  } catch {
    // Keep linear elevation profile fallback
  }

  const { points, realLengthKm } = gpsTo3DTrackPoints(
    gpsPath,
    preset.sampleStepM,
    preset.horizontalScale,
    preset.elevationScale
  );

  const baked: BakedOsmTrackData = {
    id,
    source: 'osm-overpass',
    fetchedAt: new Date().toISOString(),
    nodeCount: gpsPath.length,
    realLengthKm,
    points,
  };

  try {
    localStorage.setItem(OSM_CACHE_PREFIX + id, JSON.stringify(baked));
  } catch {
    // Ignore storage quota
  }

  return baked;
}
