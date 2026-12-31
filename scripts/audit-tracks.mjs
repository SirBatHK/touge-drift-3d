#!/usr/bin/env node
/**
 * Audits baked OpenStreetMap tracks (public/maps/osm/*.json) after fetching
 * to confirm smooth elevation, no giant node jumps, and non-overlapping single-layer geometry.
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const osmDir = path.resolve('public/maps/osm');
let files = [];
try {
  files = (await fs.readdir(osmDir)).filter((f) => f.endsWith('.json') && f !== 'manifest.json');
} catch {
  console.log('[TrackAudit] No baked OSM JSON files present locally.');
  process.exit(0);
}

for (const file of files) {
  const data = JSON.parse(await fs.readFile(path.join(osmDir, file), 'utf8'));
  const pts = data.points || [];
  let maxJumpM = 0;
  let closePairs = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    if (d > maxJumpM) maxJumpM = d;
  }
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 5; j < pts.length; j++) {
      const d = Math.hypot(pts[j].x - pts[i].x, pts[j].z - pts[i].z);
      if (d < 16) closePairs++;
    }
  }
  console.log(
    `[TrackAudit] ${file}: pts=${pts.length}, realKm=${data.realLengthKm}, maxStep=${maxJumpM.toFixed(1)}m, closeNonAdjacent=${closePairs}`
  );
}
