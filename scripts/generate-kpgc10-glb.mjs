/**
 * Generates a sculpted, proportion-accurate 1972 Nissan Skyline Hardtop 2000GT-R (KPGC10 "Hakosuka")
 * binary glTF 2.0 (.glb) model in Silver-White metallic (`#d6dbe0`) at `public/models/skyline-kpgc10.glb`.
 *
 * Reference: Nissan Heritage Collection 1972 Hardtop 2000GT-R (KPGC10)
 * Real-world KPGC10 dimensions (meters, +Z forward, Y=0 ground):
 * - Length:    4.330 m
 * - Width:     1.665 m (~1.71 m across rear black FRP overfenders)
 * - Height:    1.370 m
 * - Wheelbase: 2.570 m (Front Z = +1.30, Rear Z = -1.27)
 *
 * Run: node scripts/generate-kpgc10-glb.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// Minimal FileReader polyfill for Three.js GLTFExporter binary export under Node.js
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class NodeFileReader {
    async readAsArrayBuffer(blob) {
      const ab = await blob.arrayBuffer();
      this.result = ab;
      if (typeof this.onloadend === 'function') this.onloadend({ target: this });
      if (typeof this.onload === 'function') this.onload({ target: this });
    }
    async readAsDataURL(blob) {
      const ab = await blob.arrayBuffer();
      const b64 = Buffer.from(ab).toString('base64');
      this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
      if (typeof this.onloadend === 'function') this.onloadend({ target: this });
      if (typeof this.onload === 'function') this.onload({ target: this });
    }
  };
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Builds a watertight, strictly OUTWARD-FACING lofted 3D mesh from Z-ordered cross-section stations.
 * Each station is { z: number, pts: Array<[x, y]> } in counter-clockwise order looking from +Z
 * (i.e. bottom-center -> +X side up -> top-center -> -X side down).
 * Stations must be ordered from smallest Z (rear) to largest Z (front).
 */
function buildLoftedGeometry(stations, capEnds = true) {
  const ringLen = stations[0].pts.length;
  const positions = [];
  const indices = [];

  for (let s = 0; s < stations.length; s++) {
    const { z, pts } = stations[s];
    for (let i = 0; i < ringLen; i++) {
      positions.push(pts[i][0], pts[i][1], z);
    }
  }

  // Side quads: (b - a) is CCW tangent (+Y on +X side), (c - a) is +Z -> (b-a) x (c-a) = +X (OUTWARD!)
  for (let s = 0; s < stations.length - 1; s++) {
    const rowA = s * ringLen;
    const rowB = (s + 1) * ringLen;
    for (let i = 0; i < ringLen; i++) {
      const next = (i + 1) % ringLen;
      const a = rowA + i;
      const b = rowA + next;
      const c = rowB + i;
      const d = rowB + next;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  if (capEnds) {
    // Rear cap (station 0, facing -Z)
    const first = stations[0];
    let cx0 = 0;
    let cy0 = 0;
    for (const [x, y] of first.pts) {
      cx0 += x;
      cy0 += y;
    }
    cx0 /= ringLen;
    cy0 /= ringLen;
    const centerIdx0 = positions.length / 3;
    positions.push(cx0, cy0, first.z);
    for (let i = 0; i < ringLen; i++) {
      const next = (i + 1) % ringLen;
      indices.push(centerIdx0, next, i);
    }

    // Front cap (last station, facing +Z)
    const last = stations[stations.length - 1];
    let cx1 = 0;
    let cy1 = 0;
    for (const [x, y] of last.pts) {
      cx1 += x;
      cy1 += y;
    }
    cx1 /= ringLen;
    cy1 /= ringLen;
    const baseLast = (stations.length - 1) * ringLen;
    const centerIdx1 = positions.length / 3;
    positions.push(cx1, cy1, last.z);
    for (let i = 0; i < ringLen; i++) {
      const next = (i + 1) % ringLen;
      indices.push(centerIdx1, baseLast + i, baseLast + next);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Verify outward winding automatically via signed volume / normal-centroid check
  const posAttr = geo.attributes.position;
  const normAttr = geo.attributes.normal;
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < posAttr.count; i++) {
    cx += posAttr.getX(i);
    cy += posAttr.getY(i);
    cz += posAttr.getZ(i);
  }
  cx /= posAttr.count;
  cy /= posAttr.count;
  cz /= posAttr.count;
  let dotSum = 0;
  for (let i = 0; i < posAttr.count; i++) {
    const dx = posAttr.getX(i) - cx;
    const dy = posAttr.getY(i) - cy;
    const dz = posAttr.getZ(i) - cz;
    dotSum += dx * normAttr.getX(i) + dy * normAttr.getY(i) + dz * normAttr.getZ(i);
  }
  if (dotSum < 0) {
    throw new Error('Internal winding error: lofted geometry normals pointed inward!');
  }

  return geo;
}

/**
 * Evaluates a symmetric 18-point Hakosuka lower-body cross-section at longitudinal coordinate `z`,
 * including smooth semicircular wheel arch cutouts at front (z=+1.30) and rear (z=-1.27),
 * the iconic KPGC10 "Surfline" sweeping shoulder crease, and subtle center hood crown.
 */
function sampleLowerBodyStation(z) {
  const Z_REAR_WHEEL = -1.27;
  const Z_FRONT_WHEEL = 1.30;
  const ARCH_R = 0.365;
  const ARCH_CY = 0.335;

  // Longitudinal silhouette profile (height & width envelopes along Z from -2.10 to +2.10)
  // Nose tapers slightly from z = 1.75 -> 2.10; rear tapers slightly from z = -1.75 -> -2.10
  const noseTaper = smoothstep(1.65, 2.10, z);
  const tailTaper = smoothstep(-1.65, -2.10, z);

  // Half-width of main body (real KPGC10 = 1.665m -> 0.8325m half-width)
  const halfW = 0.828 - noseTaper * 0.055 - tailTaper * 0.052;
  const halfWBelt = halfW - 0.036;
  const halfWRocker = halfW - 0.052;

  // Top beltline & hood/trunk crown profile (distinctive long flat Hakosuka hood + crisp rear deck)
  let yBelt;
  let yCrown;
  if (z >= 0.56) {
    // Hood section: gentle sleek downward slope from cowl (0.845) to front brow (0.768)
    const t = clamp((z - 0.56) / (2.10 - 0.56), 0, 1);
    yBelt = lerp(0.842, 0.752, Math.pow(t, 1.15));
    // Subtle raised center hood power dome!
    const dome = Math.sin(t * Math.PI) * 0.018;
    yCrown = yBelt + 0.026 + dome;
  } else if (z >= -1.42) {
    // Mid-body / cabin beltline (flat classic 1970s coupe beltline)
    const t = clamp((z - -1.42) / (0.56 - -1.42), 0, 1);
    yBelt = lerp(0.848, 0.842, t);
    yCrown = yBelt + 0.014;
  } else {
    // Rear trunk decklid sloping subtly toward tail
    const t = clamp((-1.42 - z) / (2.10 - 1.42), 0, 1);
    yBelt = lerp(0.848, 0.805, t);
    yCrown = yBelt + 0.020;
  }

  // Iconic Hakosuka "Surfline": crisp horizontal body crease from front fender through door,
  // then dipping smoothly down behind the door over the rear quarter panel!
  let ySurfline;
  if (z >= -0.55) {
    ySurfline = lerp(0.655, 0.615, smoothstep(0.6, 2.1, z));
  } else {
    // Sweeps gracefully downward toward rear arch then levels into tail
    ySurfline = lerp(0.655, 0.575, smoothstep(-0.55, -1.35, z));
  }

  // Underbody floor height (tapers slightly up at front & rear overhangs)
  const yFloor = 0.215 + noseTaper * 0.065 + tailTaper * 0.075;
  const yRockerBase = yFloor + 0.048;

  // Compute real semicircular wheel-arch cutout lift at front and rear wheel zones
  let archLift = 0;
  let inArch = 0;
  for (const zw of [Z_REAR_WHEEL, Z_FRONT_WHEEL]) {
    const dz = Math.abs(z - zw);
    if (dz < ARCH_R) {
      const yArc = ARCH_CY + Math.sqrt(Math.max(0, ARCH_R * ARCH_R - dz * dz));
      archLift = Math.max(archLift, yArc);
      // Smooth blend for inner recess width near arch entry/exit
      inArch = Math.max(inArch, smoothstep(ARCH_R, ARCH_R - 0.035, dz));
    }
  }

  // Inner underbody rail stays well inboard of wheels (0.49m) inside wheel wells
  const xUnderOuter = lerp(halfWRocker * 0.92, 0.49, inArch);
  const yArchLip = Math.max(yRockerBase, archLift);
  const xArchLip = lerp(halfWRocker, halfW - 0.014, inArch);

  // Mid-lower side panel gently bulges outward (classic 1970s coke-bottle / taut sheetmetal feel)
  const yLowerMid = Math.max(yArchLip + 0.018, lerp(yRockerBase, ySurfline, 0.52));
  const xLowerMid = halfW - 0.008;

  // Surfline crease stands proud by ~10mm for crisp studio highlight!
  const ySurfSafe = Math.max(yLowerMid + 0.018, ySurfline);
  const xSurf = halfW + 0.008;

  const yUpperSide = lerp(ySurfSafe, yBelt, 0.58);
  const xUpperSide = lerp(halfW, halfWBelt, 0.45);

  // Hood / decklid inner shoulder
  const xHoodRidge = halfWBelt * 0.56;
  const yHoodRidge = lerp(yBelt, yCrown, 0.72);

  // 18-point symmetric CCW ring (looking from +Z):
  // bottom-center -> right (+X) upward -> top-center -> left (-X) downward
  const rightSide = [
    [xUnderOuter, yFloor],
    [lerp(xUnderOuter, xArchLip, inArch > 0.01 ? 0.02 : 0.65), yArchLip],
    [xArchLip, yArchLip],
    [xLowerMid, yLowerMid],
    [xSurf, ySurfSafe],
    [xUpperSide, yUpperSide],
    [halfWBelt, yBelt],
    [xHoodRidge, yHoodRidge],
  ];

  const pts = [[0, yFloor]];
  for (const p of rightSide) pts.push([p[0], p[1]]);
  pts.push([0, yCrown]);
  for (let i = rightSide.length - 1; i >= 0; i--) {
    pts.push([-rightSide[i][0], rightSide[i][1]]);
  }
  return { z, pts };
}

/** Builds a clean C-curved wrap-around chrome bumper along the X-Z plane */
function buildWrapBumperGeometry(halfW, wrapDepth, height, thickness, zFrontSign) {
  // Path in XY (which we rotate into XZ after extrusion): X = car width, Y = wrap depth
  const pts = [];
  const segs = 20;
  const rCorner = 0.14;
  const straightHalf = halfW - rCorner;

  // Outer profile from -X wrap end -> front face -> +X wrap end
  const outer = [];
  outer.push([-halfW, -wrapDepth]);
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI - (i / 6) * (Math.PI / 2);
    outer.push([-straightHalf + Math.cos(a) * rCorner, Math.sin(a) * rCorner]);
  }
  // Gentle forward bow across front face
  for (let i = 1; i < segs; i++) {
    const t = i / segs;
    const x = lerp(-straightHalf, straightHalf, t);
    const bow = Math.sin(t * Math.PI) * 0.045;
    outer.push([x, rCorner + bow]);
  }
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI / 2 - (i / 6) * (Math.PI / 2);
    outer.push([straightHalf + Math.cos(a) * rCorner, Math.sin(a) * rCorner]);
  }
  outer.push([halfW, -wrapDepth]);

  // Offset inward by thickness to form closed solid bumper beam
  const inner = [];
  const hwIn = halfW - thickness;
  const rIn = Math.max(0.05, rCorner - thickness);
  inner.push([hwIn, -wrapDepth]);
  for (let i = 6; i >= 0; i--) {
    const a = Math.PI / 2 - (i / 6) * (Math.PI / 2);
    inner.push([straightHalf + Math.cos(a) * rIn, Math.sin(a) * rIn]);
  }
  for (let i = segs - 1; i >= 1; i--) {
    const t = i / segs;
    const x = lerp(-straightHalf, straightHalf, t);
    const bow = Math.sin(t * Math.PI) * 0.045;
    inner.push([x, rIn + bow]);
  }
  for (let i = 6; i >= 0; i--) {
    const a = Math.PI - (i / 6) * (Math.PI / 2);
    inner.push([-straightHalf + Math.cos(a) * rIn, Math.sin(a) * rIn]);
  }
  inner.push([-hwIn, -wrapDepth]);

  const shape = new THREE.Shape();
  shape.moveTo(outer[0][0], outer[0][1]);
  for (let i = 1; i < outer.length; i++) shape.lineTo(outer[i][0], outer[i][1]);
  for (let i = 0; i < inner.length; i++) shape.lineTo(inner[i][0], inner[i][1]);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  // Extrude is along +Z (height); rotateX(+PI/2) maps Shape.Y -> +Z forward and Extrude.Z -> -Y (centered at 0)
  geo.translate(0, 0, -height * 0.5);
  geo.rotateX(Math.PI / 2);
  if (zFrontSign < 0) {
    geo.rotateY(Math.PI);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the signature KPGC10 thin matte-black FRP rear overfender flare.
 * Tightly hugs the rear semicircular wheel opening without covering the tire!
 */
function buildRearOverfenderGeometry(rInner = 0.362, rOuter = 0.422, flareWidth = 0.062, segs = 28) {
  const shape = new THREE.Shape();
  const startA = -0.10;
  const endA = Math.PI + 0.10;
  for (let i = 0; i <= segs; i++) {
    const a = startA + (i / segs) * (endA - startA);
    const x = Math.cos(a) * rOuter;
    const y = Math.sin(a) * rOuter;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = startA + (i / segs) * (endA - startA);
    shape.lineTo(Math.cos(a) * rInner, Math.sin(a) * rInner);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: flareWidth,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.010,
    bevelThickness: 0.010,
  });
  geo.translate(0, 0, -flareWidth * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a thin rolled metal arch trim ring (used for subtle silver-white front arch lip
 * and recessed dark inner wheelhouse ceiling liner — open arch, NEVER a solid disc!).
 */
function buildOpenArchLiner(radius, width, segs = 24) {
  // Cylinder axis Y -> rotateZ(PI/2) puts axis along X (wheel axle).
  // Use DoubleSide-safe extruded thin U-arch ring so normals face strictly toward the wheel!
  const shape = new THREE.Shape();
  const rIn = radius;
  const rOut = radius + 0.025;
  for (let i = 0; i <= segs; i++) {
    const a = -0.08 + (i / segs) * (Math.PI + 0.16);
    const x = Math.cos(a) * rOut;
    const y = Math.sin(a) * rOut;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = -0.08 + (i / segs) * (Math.PI + 0.16);
    shape.lineTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a smooth swept C-pillar sail panel that seamlessly connects the rear beltline
 * (halfW = 0.745, y = 0.84) to the hardtop roof rail (halfW = 0.585, y = 1.34) with zero gaps!
 */
function buildCPillarGeometry(sideSign) {
  // Loft along Y from y = 0.835 (beltline) to y = 1.348 (roof edge) with 6 smooth tumblehome slices!
  const slices = 7;
  const positions = [];
  const indices = [];

  for (let s = 0; s <= slices; s++) {
    const t = s / slices;
    const y = lerp(0.83, 1.348, t);
    // Smooth convex tumblehome matching the cabin greenhouse
    const curve = Math.sin(t * Math.PI * 0.5);
    const xOuter = sideSign * lerp(0.768, 0.592, Math.pow(t, 0.92));
    const xInner = sideSign * (Math.abs(xOuter) - 0.085);

    // Classic wide Hakosuka C-pillar footprint: wide at bottom (-1.47 .. -0.94), sleek at roof (-1.02 .. -0.75)
    const zFront = lerp(-0.94, -0.74, Math.pow(t, 0.95));
    const zRear = lerp(-1.46, -1.01, Math.pow(t, 0.92));
    const zMid = (zFront + zRear) * 0.5;
    const bulge = Math.sin(t * Math.PI) * 0.012 * sideSign;

    // 6-point closed loop around pillar cross-section in XZ (ordered CCW looking from +Y)
    const ring =
      sideSign > 0
        ? [
            [xInner, zRear],
            [xOuter, zRear],
            [xOuter + bulge, zMid],
            [xOuter, zFront],
            [xInner, zFront],
            [xInner, zMid],
          ]
        : [
            [xInner, zFront],
            [xOuter, zFront],
            [xOuter + bulge, zMid],
            [xOuter, zRear],
            [xInner, zRear],
            [xInner, zMid],
          ];

    for (const [rx, rz] of ring) {
      positions.push(rx, y, rz);
    }
    void curve;
  }

  const ringLen = 6;
  for (let s = 0; s < slices; s++) {
    const rA = s * ringLen;
    const rB = (s + 1) * ringLen;
    for (let i = 0; i < ringLen; i++) {
      const next = (i + 1) % ringLen;
      const a = rA + i;
      const b = rA + next;
      const c = rB + i;
      const d = rB + next;
      // Since ring is CCW from +Y and s goes +Y, outward normal is (c-a) x (b-a)
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  // Cap top & bottom
  const bottomCenter = positions.length / 3;
  positions.push(sideSign * 0.72, 0.83, -1.20);
  for (let i = 0; i < ringLen; i++) {
    const next = (i + 1) % ringLen;
    indices.push(bottomCenter, i, next);
  }
  const topBase = slices * ringLen;
  const topCenter = positions.length / 3;
  positions.push(sideSign * 0.55, 1.348, -0.88);
  for (let i = 0; i < ringLen; i++) {
    const next = (i + 1) % ringLen;
    indices.push(topCenter, topBase + next, topBase + i);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a smooth lofted cabin greenhouse shell (for glass or roof) */
function makeCabinRing(halfWBase, halfWRoof, yBase, yMid, yRoofEdge, yRoofCenter) {
  return [
    [0, yBase],
    [halfWBase, yBase],
    [lerp(halfWBase, halfWRoof, 0.52), yMid],
    [halfWRoof, yRoofEdge],
    [halfWRoof * 0.52, yRoofCenter - 0.008],
    [0, yRoofCenter],
    [-halfWRoof * 0.52, yRoofCenter - 0.008],
    [-halfWRoof, yRoofEdge],
    [-lerp(halfWBase, halfWRoof, 0.52), yMid],
    [-halfWBase, yBase],
  ];
}

function buildKpgc10Scene() {
  const root = new THREE.Group();
  root.name = 'Skyline_2000GTR_KPGC10';

  // === Authentic 1972 Nissan Heritage Collection Silver-White PBR Materials ===
  const bodyPaintMat = new THREE.MeshPhysicalMaterial({
    name: 'Body_Paint_SilverWhite',
    color: '#d6dbe0',
    metalness: 0.72,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });

  const blackTrimMat = new THREE.MeshStandardMaterial({
    name: 'Trim_MatteBlack',
    color: '#17191d',
    metalness: 0.22,
    roughness: 0.62,
  });

  const wheelhouseMat = new THREE.MeshStandardMaterial({
    name: 'Trim_Wheelhouse',
    color: '#111317',
    metalness: 0.1,
    roughness: 0.88,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    name: 'Chrome_Trim',
    color: '#f1f5f9',
    metalness: 0.96,
    roughness: 0.08,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    name: 'Glass_Window',
    color: '#111927',
    metalness: 0.06,
    roughness: 0.05,
    transmission: 0.55,
    ior: 1.5,
    thickness: 0.14,
    transparent: true,
    opacity: 0.82,
  });

  const interiorMat = new THREE.MeshStandardMaterial({
    name: 'Interior_VinylBlack',
    color: '#181a20',
    metalness: 0.05,
    roughness: 0.86,
  });

  const woodRimMat = new THREE.MeshStandardMaterial({
    name: 'Interior_SteeringWood',
    color: '#6b3e1f',
    metalness: 0.12,
    roughness: 0.35,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    name: 'Tire_Rubber',
    color: '#191b1f',
    metalness: 0.05,
    roughness: 0.84,
  });

  // Authentic photo-1.png satin-black racing steel wheels with bright chrome center cap!
  const wheelBlackMat = new THREE.MeshStandardMaterial({
    name: 'Rim_SportBlack',
    color: '#1c1f26',
    metalness: 0.62,
    roughness: 0.36,
  });

  const headlightGlassMat = new THREE.MeshStandardMaterial({
    name: 'Headlight_Lens',
    color: '#f8fafc',
    emissive: '#fef9c3',
    emissiveIntensity: 1.45,
    metalness: 0.25,
    roughness: 0.1,
  });

  const amberMat = new THREE.MeshStandardMaterial({
    name: 'Indicator_Amber',
    color: '#f59e0b',
    emissive: '#d97706',
    emissiveIntensity: 0.55,
    roughness: 0.2,
  });

  const redBadgeMat = new THREE.MeshStandardMaterial({
    name: 'Badge_GTR_Red',
    color: '#dc2626',
    emissive: '#991b1b',
    emissiveIntensity: 0.35,
    metalness: 0.35,
    roughness: 0.25,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    name: 'Taillight_Brake',
    color: '#b91c1c',
    emissive: '#dc2626',
    emissiveIntensity: 0.75,
    roughness: 0.2,
  });

  const reverseLightMat = new THREE.MeshStandardMaterial({
    name: 'Reverse_Light',
    color: '#e2e8f0',
    emissive: '#f8fafc',
    emissiveIntensity: 0.18,
    roughness: 0.2,
  });

  const plateMat = new THREE.MeshStandardMaterial({
    name: 'License_Plate',
    color: '#f1f5f9',
    roughness: 0.45,
  });

  // === 1. SCULPTED LOWER BODY SHELL WITH REAL SEMICIRCULAR WHEEL ARCHES & SURFLINE ===
  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'Chassis_Body';
  root.add(bodyGroup);

  // Dense Z-station list with fine resolution across front and rear wheel arches!
  const zList = [
    -2.10, -1.96, -1.78, -1.66, -1.635, -1.58, -1.50, -1.40, -1.27, -1.14, -1.04, -0.96, -0.905,
    -0.88, -0.68, -0.35, 0.0, 0.35, 0.56, 0.78, 0.91, 0.935, 0.99, 1.07, 1.17, 1.30, 1.43, 1.53,
    1.61, 1.665, 1.69, 1.84, 1.98, 2.09,
  ];
  const lowerStations = zList.map((z) => sampleLowerBodyStation(z));
  const lowerBodyMesh = new THREE.Mesh(buildLoftedGeometry(lowerStations, true), bodyPaintMat);
  lowerBodyMesh.name = 'body_main_shell';
  bodyGroup.add(lowerBodyMesh);

  // Subtle dark cowl intake louver right at base of windshield
  const cowlVent = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.016, 0.11), blackTrimMat);
  cowlVent.name = 'trim_cowl_vent';
  cowlVent.position.set(0, 0.852, 0.60);
  bodyGroup.add(cowlVent);

  // Side details: crisp chrome rocker sill, door handles, amber front side-marker, Skyline fender script badge
  for (const sx of [-1, 1]) {
    // Chrome rocker sill trim between wheel arches
    const rockerChrome = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.032, 1.72), chromeMat);
    rockerChrome.name = sx > 0 ? 'chrome_rocker_L' : 'chrome_rocker_R';
    rockerChrome.position.set(sx * 0.782, 0.275, 0.02);
    bodyGroup.add(rockerChrome);

    // Sleek classic chrome door handle
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.024, 0.15), chromeMat);
    handle.name = sx > 0 ? 'chrome_handle_L' : 'chrome_handle_R';
    handle.position.set(sx * 0.822, 0.76, -0.32);
    bodyGroup.add(handle);

    // Small amber front fender side marker (photo-1.png)
    const sideMarker = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.032, 0.105), amberMat);
    sideMarker.name = sx > 0 ? 'indicator_side_L' : 'indicator_side_R';
    sideMarker.position.set(sx * 0.812, 0.65, 1.76);
    bodyGroup.add(sideMarker);

    // Classic Skyline script emblem behind front wheel arch (photo-1.png)
    const sideBadge = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.038, 0.13), chromeMat);
    sideBadge.name = sx > 0 ? 'chrome_side_badge_L' : 'chrome_side_badge_R';
    sideBadge.position.set(sx * 0.824, 0.56, 0.72);
    bodyGroup.add(sideBadge);
  }

  // Recessed dark open wheelhouse arch liners (strictly tucked INSIDE fender skin, never covering tires!)
  const linerGeo = buildOpenArchLiner(0.362, 0.27, 24);
  const wheelSpecs = [
    { key: 'FL', x: 0.685, z: 1.30, isRear: false },
    { key: 'FR', x: -0.685, z: 1.30, isRear: false },
    { key: 'RL', x: 0.695, z: -1.27, isRear: true },
    { key: 'RR', x: -0.695, z: -1.27, isRear: true },
  ];
  for (const w of wheelSpecs) {
    const liner = new THREE.Mesh(linerGeo, wheelhouseMat);
    liner.name = `trim_wheelwell_${w.key}`;
    // Positioned at |x| = 0.64 so outer edge reaches 0.775 (strictly inside 0.828 fender!)
    liner.position.set(Math.sign(w.x) * 0.64, 0.335, w.z);
    bodyGroup.add(liner);
  }

  // Subtle body-colored rolled arch lip on FRONT arches ONLY (matches photo-1.png!)
  const frontLipGeo = buildRearOverfenderGeometry(0.362, 0.392, 0.024, 24);
  for (const sx of [-1, 1]) {
    const frontLip = new THREE.Mesh(frontLipGeo, bodyPaintMat);
    frontLip.name = sx > 0 ? 'body_front_arch_lip_L' : 'body_front_arch_lip_R';
    frontLip.position.set(sx * 0.818, 0.335, 1.30);
    bodyGroup.add(frontLip);
  }

  // === 2. SIGNATURE KPGC10 REAR MATTE-BLACK FRP OVERFENDERS ONLY (Exact match to photo-1.png!) ===
  const rearOverfenderGeo = buildRearOverfenderGeometry(0.362, 0.422, 0.062, 28);
  for (const sx of [-1, 1]) {
    const arch = new THREE.Mesh(rearOverfenderGeo, blackTrimMat);
    arch.name = sx > 0 ? 'trim_rear_overfender_L' : 'trim_rear_overfender_R';
    arch.position.set(sx * 0.834, 0.335, -1.27);
    bodyGroup.add(arch);
  }

  // === 3. PILLARLESS 2-DOOR HARDTOP GREENHOUSE, ROOF & SEAMLESS SWEPT C-PILLARS ===
  // Recessed continuous glass greenhouse with crisp flat-sloped windshield & rear window!
  const glassStations = [
    { z: -1.40, pts: makeCabinRing(0.735, 0.715, 0.835, 0.842, 0.852, 0.858) },
    { z: -0.96, pts: makeCabinRing(0.748, 0.576, 0.835, 1.11, 1.335, 1.350) },
    { z: 0.06, pts: makeCabinRing(0.748, 0.576, 0.835, 1.11, 1.335, 1.350) },
    { z: 0.54, pts: makeCabinRing(0.735, 0.715, 0.835, 0.842, 0.852, 0.858) },
  ];
  const glassMesh = new THREE.Mesh(buildLoftedGeometry(glassStations, true), glassMat);
  glassMesh.name = 'glass_greenhouse';
  bodyGroup.add(glassMesh);

  // Smooth Curved Hardtop Roof Panel (watertight outward lofted crown, H = 1.370m)
  const roofStations = [
    { z: -1.03, pts: makeCabinRing(0.585, 0.572, 1.318, 1.336, 1.350, 1.366) },
    { z: -0.70, pts: makeCabinRing(0.602, 0.588, 1.324, 1.344, 1.360, 1.374) },
    { z: -0.32, pts: makeCabinRing(0.605, 0.590, 1.325, 1.346, 1.362, 1.376) },
    { z: 0.09, pts: makeCabinRing(0.592, 0.578, 1.318, 1.336, 1.350, 1.364) },
  ];
  const roofMesh = new THREE.Mesh(buildLoftedGeometry(roofStations, true), bodyPaintMat);
  roofMesh.name = 'body_roof';
  bodyGroup.add(roofMesh);

  // Seamless Sculpted C-Pillars + Slender A-Pillars + Chrome Drip Rail & Window Trim + Round C-Pillar Badge
  for (const sx of [-1, 1]) {
    // Slender A-pillar cleanly bridging cowl corner (z=0.55, y=0.835) to front roof corner (z=0.07, y=1.335)
    const aStart = new THREE.Vector3(sx * 0.742, 0.835, 0.55);
    const aEnd = new THREE.Vector3(sx * 0.588, 1.335, 0.07);
    const aVec = new THREE.Vector3().subVectors(aEnd, aStart);
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.052, aVec.length() + 0.03, 0.058), bodyPaintMat);
    aPillar.name = sx > 0 ? 'body_apillar_L' : 'body_apillar_R';
    aPillar.position.copy(aStart).add(aEnd).multiplyScalar(0.5);
    aPillar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), aVec.clone().normalize());
    bodyGroup.add(aPillar);

    // Thin bright chrome molding along outer edge of A-pillar
    const aChrome = new THREE.Mesh(new THREE.BoxGeometry(0.018, aVec.length() + 0.02, 0.022), chromeMat);
    aChrome.position.copy(aPillar.position).add(new THREE.Vector3(sx * 0.024, 0, 0.022));
    aChrome.quaternion.copy(aPillar.quaternion);
    bodyGroup.add(aChrome);

    // Seamless contoured C-pillar sail panel!
    const cPillar = new THREE.Mesh(buildCPillarGeometry(sx), bodyPaintMat);
    cPillar.name = sx > 0 ? 'body_cpillar_L' : 'body_cpillar_R';
    bodyGroup.add(cPillar);

    // Iconic round Skyline chrome C-pillar badge flush on the C-pillar!
    const cBadgeOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.018, 22), chromeMat);
    cBadgeOuter.name = sx > 0 ? 'chrome_cpillar_badge_L' : 'chrome_cpillar_badge_R';
    cBadgeOuter.rotation.z = Math.PI / 2 - sx * 0.30;
    cBadgeOuter.position.set(sx * 0.712, 1.00, -1.16);
    bodyGroup.add(cBadgeOuter);

    const cBadgeCore = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.022, 18), blackTrimMat);
    cBadgeCore.rotation.z = Math.PI / 2 - sx * 0.30;
    cBadgeCore.position.set(sx * 0.714, 1.00, -1.16);
    bodyGroup.add(cBadgeCore);

    // Chrome roof drip rail running smoothly above pillarless side glass
    const dripRail = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.018, 1.12), chromeMat);
    dripRail.name = sx > 0 ? 'chrome_drip_rail_L' : 'chrome_drip_rail_R';
    dripRail.position.set(sx * 0.598, 1.335, -0.46);
    bodyGroup.add(dripRail);

    // Chrome window beltline trim along bottom of side glass
    const beltChrome = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.020, 1.50), chromeMat);
    beltChrome.name = sx > 0 ? 'chrome_belt_L' : 'chrome_belt_R';
    beltChrome.position.set(sx * 0.768, 0.848, -0.22);
    bodyGroup.add(beltChrome);

    // Subtle thin chrome front vent-window divider (signature of 1972 KPGC10 hardtop!)
    const ventStart = new THREE.Vector3(sx * 0.750, 0.845, 0.24);
    const ventEnd = new THREE.Vector3(sx * 0.595, 1.33, 0.04);
    const ventVec = new THREE.Vector3().subVectors(ventEnd, ventStart);
    const ventBar = new THREE.Mesh(new THREE.BoxGeometry(0.016, ventVec.length(), 0.018), chromeMat);
    ventBar.position.copy(ventStart).add(ventEnd).multiplyScalar(0.5);
    ventBar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ventVec.clone().normalize());
    bodyGroup.add(ventBar);
  }

  // Top & bottom chrome windshield trim + twin slender windshield wipers
  const wsTopChrome = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.020, 0.022), chromeMat);
  wsTopChrome.position.set(0, 1.335, 0.085);
  const wsBotChrome = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.018, 0.022), chromeMat);
  wsBotChrome.position.set(0, 0.845, 0.555);
  bodyGroup.add(wsTopChrome, wsBotChrome);

  for (const wx of [-0.26, 0.24]) {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.014, 0.018), blackTrimMat);
    wiper.position.set(wx, 0.865, 0.52);
    wiper.rotation.y = 0.16;
    bodyGroup.add(wiper);
  }

  // === 4. SPARTAN RACING INTERIOR (Visible through clear pillarless glass!) ===
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.18, 0.34), interiorMat);
  dash.name = 'interior_dashboard';
  dash.position.set(0, 0.86, 0.34);
  bodyGroup.add(dash);

  // RHD Steering Wheel (on right side: x = -0.34 in +Z forward / -X right)
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.016, 10, 24), woodRimMat);
  wheelRim.name = 'interior_steering_wheel';
  wheelRim.position.set(-0.34, 0.96, 0.16);
  wheelRim.rotation.x = 0.38;
  bodyGroup.add(wheelRim);

  // Twin Spartan Full Bucket Seats (matching photo-1.png visible headrests)
  for (const sx of [-0.34, 0.34]) {
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.44, 0.10), interiorMat);
    seatBack.name = sx < 0 ? 'interior_seat_driver' : 'interior_seat_passenger';
    seatBack.position.set(sx, 0.96, -0.32);
    seatBack.rotation.x = -0.18;
    bodyGroup.add(seatBack);

    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.13, 0.085), interiorMat);
    headrest.position.set(sx, 1.20, -0.37);
    bodyGroup.add(headrest);
  }

  // === 5. ICONIC HAKOSUKA FRONT GRILLE, QUAD HEADLIGHTS, CURVED CHROME BUMPER & FENDER MIRRORS ===
  // Recessed black grille housing
  const grilleRecess = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.23, 0.06), blackTrimMat);
  grilleRecess.name = 'trim_front_grille';
  grilleRecess.position.set(0, 0.60, 2.09);
  bodyGroup.add(grilleRecess);

  // Fine horizontal grille slat bars inside center grille
  for (const gy of [0.54, 0.58, 0.62, 0.66]) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.010, 0.03), blackTrimMat);
    slat.position.set(0, gy, 2.118);
    bodyGroup.add(slat);
  }

  // Bright Chrome Outer Grille Surround + Center Accent Bar
  const gTop = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.022, 0.045), chromeMat);
  gTop.position.set(0, 0.718, 2.112);
  const gBot = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.022, 0.045), chromeMat);
  gBot.position.set(0, 0.482, 2.112);
  const gMid = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.016, 0.038), chromeMat);
  gMid.position.set(0, 0.60, 2.122);
  const gLeft = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.255, 0.045), chromeMat);
  gLeft.position.set(0.73, 0.60, 2.112);
  const gRight = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.255, 0.045), chromeMat);
  gRight.position.set(-0.73, 0.60, 2.112);
  bodyGroup.add(gTop, gBot, gMid, gLeft, gRight);

  // Quad Round Headlights with Chrome Bezels
  const hlPositions = [-0.59, -0.41, 0.41, 0.59];
  for (let i = 0; i < hlPositions.length; i++) {
    const hx = hlPositions[i];
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.074, 0.012, 10, 22), chromeMat);
    bezel.name = `chrome_headlight_bezel_${i}`;
    bezel.position.set(hx, 0.60, 2.124);
    bodyGroup.add(bezel);

    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.026, 20), headlightGlassMat);
    lens.name = `headlight_lens_${i}`;
    lens.rotation.x = Math.PI / 2;
    lens.position.set(hx, 0.60, 2.118);
    bodyGroup.add(lens);
  }

  // Iconic Offset Red/Chrome GT-R Grille Emblem (photo-1.png!)
  const gtrPlate = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.052, 0.024), chromeMat);
  gtrPlate.position.set(-0.17, 0.60, 2.132);
  const gtrRedR = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.040, 0.028), redBadgeMat);
  gtrRedR.position.set(-0.21, 0.60, 2.135);
  bodyGroup.add(gtrPlate, gtrRedR);

  // Sleek Curved Wrap-Around Chrome Front Bumper + Lower Amber Turn Signals + NISSAN Front Plate
  const frontBumper = new THREE.Mesh(buildWrapBumperGeometry(0.835, 0.25, 0.088, 0.065, 1), chromeMat);
  frontBumper.name = 'chrome_front_bumper';
  frontBumper.position.set(0, 0.385, 2.02);
  bodyGroup.add(frontBumper);

  for (const sx of [-1, 1]) {
    // Subtle bumper overriders
    const overrider = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.11, 0.055), chromeMat);
    overrider.position.set(sx * 0.34, 0.39, 2.205);
    bodyGroup.add(overrider);

    // Recessed amber front turn signal tucked right below outer headlights
    const turnLamp = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.038, 0.04), amberMat);
    turnLamp.position.set(sx * 0.54, 0.455, 2.105);
    bodyGroup.add(turnLamp);
  }

  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.02), plateMat);
  frontPlate.name = 'plate_front';
  frontPlate.position.set(0, 0.315, 2.225);
  bodyGroup.add(frontPlate);

  // Signature Matte-Black Bullet Fender Mirrors on Front Fenders (photo-1.png!)
  for (const sx of [-1, 1]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.018, 0.065), blackTrimMat);
    base.position.set(sx * 0.66, 0.805, 1.38);
    bodyGroup.add(base);

    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.015, 0.135, 10), blackTrimMat);
    stalk.position.set(sx * 0.68, 0.865, 1.37);
    stalk.rotation.z = sx * -0.28;
    stalk.rotation.x = -0.22;
    bodyGroup.add(stalk);

    const housing = new THREE.Mesh(new THREE.SphereGeometry(0.058, 16, 12), blackTrimMat);
    housing.name = sx > 0 ? 'trim_fender_mirror_L' : 'trim_fender_mirror_R';
    housing.scale.set(1.25, 0.78, 1.32);
    housing.position.set(sx * 0.71, 0.925, 1.35);
    bodyGroup.add(housing);
  }

  // === 6. SIGNATURE HAKOSUKA REAR FASCIA (Quad Rectangular Taillights, Curved Chrome Bumper, Dual Exhaust) ===
  const rearPanel = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.22, 0.05), blackTrimMat);
  rearPanel.name = 'trim_rear_garnish';
  rearPanel.position.set(0, 0.62, -2.095);
  bodyGroup.add(rearPanel);

  const rTop = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.020, 0.04), chromeMat);
  rTop.position.set(0, 0.73, -2.11);
  const rBot = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.020, 0.04), chromeMat);
  rBot.position.set(0, 0.51, -2.11);
  bodyGroup.add(rTop, rBot);

  // Quad Classic Rectangular-Rounded Hakosuka Taillights + Reverse Lights
  const tailOffsets = [-0.55, -0.33, 0.33, 0.55];
  for (let i = 0; i < tailOffsets.length; i++) {
    const tx = tailOffsets[i];
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.135, 0.028), chromeMat);
    bezel.position.set(tx, 0.62, -2.112);
    bodyGroup.add(bezel);

    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.105, 0.032), taillightMat);
    lamp.name = `taillight_brake_${i}`;
    lamp.position.set(tx, 0.62, -2.12);
    bodyGroup.add(lamp);
  }
  for (const sx of [-0.14, 0.14]) {
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.06, 0.028), reverseLightMat);
    rev.name = sx > 0 ? 'reverse_light_L' : 'reverse_light_R';
    rev.position.set(sx, 0.57, -2.118);
    bodyGroup.add(rev);
  }

  // Rear Plate & Curved Chrome Wrap-Around Rear Bumper
  const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.02), plateMat);
  rearPlate.name = 'plate_rear';
  rearPlate.position.set(0, 0.47, -2.125);
  bodyGroup.add(rearPlate);

  const rearBumper = new THREE.Mesh(buildWrapBumperGeometry(0.835, 0.25, 0.088, 0.065, -1), chromeMat);
  rearBumper.name = 'chrome_rear_bumper';
  rearBumper.position.set(0, 0.385, -2.01);
  bodyGroup.add(rearBumper);

  // Classic Hakosuka Twin Chrome Exhaust Tips (rear left!)
  for (const ex of [0.42, 0.53]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.26, 16), chromeMat);
    pipe.name = 'chrome_exhaust_pipe';
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.24, -2.08);
    bodyGroup.add(pipe);
  }

  // === 7. 4 NAMED WHEELS (Wheel_FL, Wheel_FR, Wheel_RL, Wheel_RR) — Classic 14" Black Racing Wheels ===
  const wheelRadius = 0.310;
  const tireWidth = 0.205;

  for (const w of wheelSpecs) {
    const wheelGroup = new THREE.Group();
    wheelGroup.name = `Wheel_${w.key}`;
    wheelGroup.position.set(w.x, wheelRadius, w.z);

    // Vintage 70-series rounded-shoulder tire
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius, wheelRadius, tireWidth, 32),
      tireMat
    );
    tire.name = `Tire_${w.key}`;
    tire.rotation.z = Math.PI / 2;
    wheelGroup.add(tire);

    for (const side of [-1, 1]) {
      const shoulder = new THREE.Mesh(
        new THREE.TorusGeometry(wheelRadius - 0.046, 0.046, 12, 32),
        tireMat
      );
      shoulder.rotation.y = Math.PI / 2;
      shoulder.position.x = side * (tireWidth * 0.33);
      wheelGroup.add(shoulder);
    }

    // Satin-black 14" racing steel wheel dish (exact match to photo-1.png!)
    const outSign = Math.sign(w.x);
    const rimBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelRadius * 0.61, wheelRadius * 0.61, tireWidth + 0.014, 28),
      wheelBlackMat
    );
    rimBarrel.name = `Rim_SportBlack_${w.key}`;
    rimBarrel.rotation.z = Math.PI / 2;
    wheelGroup.add(rimBarrel);

    // Outer steel rim lip ring
    const rimLip = new THREE.Mesh(
      new THREE.TorusGeometry(wheelRadius * 0.59, 0.016, 10, 28),
      wheelBlackMat
    );
    rimLip.name = `Rim_SportBlack_Lip_${w.key}`;
    rimLip.rotation.y = Math.PI / 2;
    rimLip.position.x = outSign * (tireWidth * 0.51);
    wheelGroup.add(rimLip);

    // 8 subtle spokes/cooling ribs
    for (let s = 0; s < 8; s++) {
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.022, wheelRadius * 0.48, 0.036),
        wheelBlackMat
      );
      spoke.name = `Rim_SportBlack_Spoke_${w.key}_${s}`;
      const a = (s / 8) * Math.PI * 2;
      spoke.position.set(outSign * (tireWidth * 0.48), Math.cos(a) * 0.09, Math.sin(a) * 0.09);
      spoke.rotation.x = a;
      wheelGroup.add(spoke);
    }

    // Bright chrome center hub dust cap + 4 chrome lug nuts (signature photo-1.png look!)
    const centerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.044, 0.034, 18), chromeMat);
    centerCap.name = `Chrome_HubCap_${w.key}`;
    centerCap.rotation.z = Math.PI / 2;
    centerCap.position.x = outSign * (tireWidth * 0.515);
    wheelGroup.add(centerCap);

    for (let l = 0; l < 4; l++) {
      const a = (l / 4) * Math.PI * 2 + Math.PI / 4;
      const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.018, 8), chromeMat);
      lug.name = `Chrome_Lug_${w.key}_${l}`;
      lug.rotation.z = Math.PI / 2;
      lug.position.set(outSign * (tireWidth * 0.515), Math.cos(a) * 0.064, Math.sin(a) * 0.064);
      wheelGroup.add(lug);
    }

    root.add(wheelGroup);
  }

  return root;
}

async function main() {
  const scene = new THREE.Scene();
  const car = buildKpgc10Scene();
  scene.add(car);
  scene.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(car);
  const size = new THREE.Vector3();
  box.getSize(size);
  let meshCount = 0;
  let triCount = 0;
  car.traverse((obj) => {
    if (obj.isMesh) {
      meshCount++;
      const g = obj.geometry;
      triCount += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
    }
  });

  const exporter = new GLTFExporter();
  const glbBuffer = await new Promise((resolve, reject) => {
    exporter.parse(
      car,
      (result) => {
        if (result instanceof ArrayBuffer) resolve(Buffer.from(result));
        else reject(new Error('GLTFExporter did not return binary ArrayBuffer'));
      },
      (err) => reject(err),
      { binary: true, onlyVisible: true }
    );
  });

  const outPath = path.resolve('public/models/skyline-kpgc10.glb');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, glbBuffer);

  console.log(`[KPGC10 GLB] Exported -> ${outPath}`);
  console.log(`  Size: ${(glbBuffer.length / 1024).toFixed(1)} KB`);
  console.log(`  Dimensions (W x H x L): ${size.x.toFixed(3)}m x ${size.y.toFixed(3)}m x ${size.z.toFixed(3)}m`);
  console.log(`  Meshes: ${meshCount}, Triangles: ${Math.round(triCount)}`);
  console.log(`  Ground minY: ${box.min.y.toFixed(4)}m`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
