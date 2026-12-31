#!/usr/bin/env node
/**
 * Build-time OpenStreetMap Overpass API + Open-Meteo Elevation fetcher.
 * Fetches real OSM road geometry for:
 *   1. haruna        -> Mount Haruna (Gunma Prefectural Route 33 downhill + 5 hairpins)
 *   2. tuen-mun-road -> Hong Kong Tuen Mun Road (Route 9 westbound coastal expressway)
 *
 * Outputs baked JSON files into public/maps/osm/<id>.json so GitHub Pages loads
 * genuine OpenStreetMap road data instantaneously with zero runtime API latency.
 */

import fs from 'node:fs/promises';
import path from 'node:path';

const PRESETS = [
  {
    id: 'haruna',
    name: '榛名山（群馬縣道33號）',
    overpassQuery:
      '[out:json][timeout:30];way["highway"~"secondary|primary|tertiary"]["ref"~"33"](36.470,138.872,36.498,138.918);(._;>;);out body;',
    startLat: 36.4732,
    startLon: 138.8772,
    endLat: 36.4958,
    endLon: 138.9128,
    sampleStepM: 28,
    horizontalScale: 0.55,
    elevationScale: 0.45,
    startEleM: 1100,
    endEleM: 720,
  },
  {
    id: 'tuen-mun-road',
    name: '屯門公路（香港9號幹線）',
    overpassQuery:
      '[out:json][timeout:30];(way["highway"~"trunk|motorway|primary"]["name"~"屯門公路|Tuen Mun Road",i](22.356,113.972,22.392,114.110);way["highway"~"trunk|motorway|primary"]["name:en"~"Tuen Mun Road",i](22.356,113.972,22.392,114.110););(._;>;);out body;',
    startLat: 22.3708,
    startLon: 114.0845,
    endLat: 22.3688,
    endLon: 113.9985,
    sampleStepM: 34,
    horizontalScale: 0.48,
    elevationScale: 0.65,
    startEleM: 48,
    endEleM: 22,
  },
];

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function extractPath(data, preset) {
  const nodes = new Map();
  const adj = new Map();
  for (const el of data.elements || []) {
    if (el.type === 'node') nodes.set(el.id, { lat: el.lat, lon: el.lon });
  }
  const addEdge = (a, b) => {
    const na = nodes.get(a);
    const nb = nodes.get(b);
    if (!na || !nb) return;
    const w = haversineMeters(na.lat, na.lon, nb.lat, nb.lon);
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a).push({ to: b, w });
  };
  for (const el of data.elements || []) {
    if (el.type !== 'way' || !Array.isArray(el.nodes) || el.nodes.length < 2) continue;
    const oneway = el.tags?.oneway;
    const forward = oneway !== '-1';
    const backward = oneway !== 'yes' && oneway !== '1' && oneway !== 'true';
    for (let i = 0; i < el.nodes.length - 1; i++) {
      if (forward) addEdge(el.nodes[i], el.nodes[i + 1]);
      if (backward) addEdge(el.nodes[i + 1], el.nodes[i]);
    }
  }

  const allGraphNodes = Array.from(adj.keys()).filter((id) => nodes.has(id));
  if (allGraphNodes.length < 10) return [];

  // Multi-source / multi-target candidates handle dual-carriageway oneway highways cleanly!
  const startCandidates = allGraphNodes
    .map((id) => ({ id, d: haversineMeters(nodes.get(id).lat, nodes.get(id).lon, preset.startLat, preset.startLon) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 12);

  const endCandidateSet = new Set(
    allGraphNodes
      .map((id) => ({ id, d: haversineMeters(nodes.get(id).lat, nodes.get(id).lon, preset.endLat, preset.endLon) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 12)
      .map((x) => x.id)
  );

  const dist = new Map();
  const prev = new Map();
  const visited = new Set();
  for (const sc of startCandidates) {
    dist.set(sc.id, sc.d * 0.25);
  }

  let reachedEnd = -1;
  while (true) {
    let u = -1;
    let bestD = Infinity;
    for (const [id, d] of dist.entries()) {
      if (!visited.has(id) && d < bestD) {
        bestD = d;
        u = id;
      }
    }
    if (u === -1) break;
    if (endCandidateSet.has(u)) {
      reachedEnd = u;
      break;
    }
    visited.add(u);
    for (const edge of adj.get(u) ?? []) {
      const alt = bestD + edge.w;
      if (alt < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, alt);
        prev.set(edge.to, u);
      }
    }
  }

  if (reachedEnd === -1 || !prev.has(reachedEnd)) return [];
  const ids = [];
  let cur = reachedEnd;
  while (cur !== undefined) {
    ids.push(cur);
    cur = prev.get(cur);
  }
  ids.reverse();

  return ids.map((id, idx) => {
    const n = nodes.get(id);
    const frac = idx / Math.max(1, ids.length - 1);
    return {
      lat: n.lat,
      lon: n.lon,
      ele: preset.startEleM + (preset.endEleM - preset.startEleM) * frac,
    };
  });
}

function projectAndResample(gps, preset) {
  const originLat = gps[0].lat;
  const originLon = gps[0].lon;
  const cosLat = Math.cos((originLat * Math.PI) / 180);
  const mPerLat = 111320;
  const mPerLon = 111320 * cosLat;
  let minEle = Infinity;
  let totalRealMeters = 0;

  const raw = gps.map((p, i) => {
    if (p.ele < minEle) minEle = p.ele;
    if (i > 0) totalRealMeters += haversineMeters(gps[i - 1].lat, gps[i - 1].lon, p.lat, p.lon);
    return {
      x: -(p.lon - originLon) * mPerLon * preset.horizontalScale,
      y: p.ele,
      z: (p.lat - originLat) * mPerLat * preset.horizontalScale,
    };
  });
  for (const pt of raw) pt.y = 14 + (pt.y - minEle) * preset.elevationScale;

  const dx0 = raw[Math.min(2, raw.length - 1)].x - raw[0].x;
  const dz0 = raw[Math.min(2, raw.length - 1)].z - raw[0].z;
  const heading = Math.atan2(dx0, dz0);
  const cosR = Math.cos(-heading);
  const sinR = Math.sin(-heading);
  const rot = raw.map((pt) => ({
    x: pt.x * cosR - pt.z * sinR,
    y: pt.y,
    z: pt.x * sinR + pt.z * cosR,
  }));

  const cum = [0];
  for (let i = 1; i < rot.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(rot[i].x - rot[i - 1].x, rot[i].y - rot[i - 1].y, rot[i].z - rot[i - 1].z));
  }
  const totalScaled = cum[cum.length - 1];
  const count = Math.max(24, Math.min(220, Math.round(totalScaled / preset.sampleStepM)));
  const points = [];
  let seg = 0;
  for (let k = 0; k <= count; k++) {
    const targetD = (k / count) * totalScaled;
    while (seg < cum.length - 2 && cum[seg + 1] < targetD) seg++;
    const f = cum[seg + 1] > cum[seg] ? (targetD - cum[seg]) / (cum[seg + 1] - cum[seg]) : 0;
    const a = rot[seg];
    const b = rot[seg + 1];
    points.push({
      x: Number((a.x + (b.x - a.x) * f).toFixed(2)),
      y: Number((a.y + (b.y - a.y) * f).toFixed(2)),
      z: Number((a.z + (b.z - a.z) * f).toFixed(2)),
    });
  }
  return { points, realLengthKm: Number((totalRealMeters / 1000).toFixed(2)) };
}

async function fetchOne(preset) {
  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];
  let json = null;
  for (const ep of endpoints) {
    try {
      const res = await fetch(`${ep}?data=${encodeURIComponent(preset.overpassQuery)}`, {
        headers: { 'User-Agent': 'TougeDrift3D-OSM-Builder/1.0' },
        signal: AbortSignal.timeout(25000),
      });
      if (res.ok) {
        json = await res.json();
        if (json?.elements?.length) break;
      }
    } catch (err) {
      console.warn(`[OSM] ${ep} failed for ${preset.id}:`, err.message);
    }
  }
  if (!json?.elements?.length) {
    console.warn(`[OSM] Skipping ${preset.id} (Overpass unreachable; bundled fallback will be used)`);
    return;
  }

  const gps = extractPath(json, preset);
  if (gps.length < 15) {
    console.warn(`[OSM] Extracted path too short for ${preset.id} (${gps.length} nodes)`);
    return;
  }

  // Enrich with real Open-Meteo elevation
  try {
    const stride = Math.max(1, Math.ceil(gps.length / 80));
    const sampled = gps.filter((_, i) => i % stride === 0 || i === gps.length - 1);
    const lats = sampled.map((p) => p.lat.toFixed(5)).join(',');
    const lons = sampled.map((p) => p.lon.toFixed(5)).join(',');
    const eRes = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`, {
      signal: AbortSignal.timeout(15000),
    });
    if (eRes.ok) {
      const eJson = await eRes.json();
      if (Array.isArray(eJson.elevation) && eJson.elevation.length === sampled.length) {
        for (let i = 0; i < gps.length; i++) {
          const si = Math.min(sampled.length - 1, Math.round(i / stride));
          if (typeof eJson.elevation[si] === 'number') gps[i].ele = eJson.elevation[si];
        }
      }
    }
  } catch (err) {
    console.warn(`[OSM] Elevation API skipped for ${preset.id}:`, err.message);
  }

  const { points, realLengthKm } = projectAndResample(gps, preset);
  const outDir = path.resolve('public/maps/osm');
  await fs.mkdir(outDir, { recursive: true });
  const payload = {
    id: preset.id,
    source: 'osm-baked',
    fetchedAt: new Date().toISOString(),
    nodeCount: gps.length,
    realLengthKm,
    points,
  };
  await fs.writeFile(path.join(outDir, `${preset.id}.json`), JSON.stringify(payload, null, 2));
  console.log(`[OSM] Baked ${preset.id}: ${gps.length} OSM nodes -> ${points.length} 3D pts (${realLengthKm} km)`);
  return true;
}

const bakedIds = [];
for (const preset of PRESETS) {
  const ok = await fetchOne(preset);
  if (ok) bakedIds.push(preset.id);
}
const outDir = path.resolve('public/maps/osm');
await fs.mkdir(outDir, { recursive: true });
await fs.writeFile(path.join(outDir, 'manifest.json'), JSON.stringify({ baked: bakedIds }, null, 2));
console.log(`[OSM] Manifest updated:`, bakedIds);
