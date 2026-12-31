import { GpsPoint, gpsTo3DTrackPoints, OSM_PRESETS } from '../engine/osmTrackLoader';
import { Vec3Point } from '../types/game';

/**
 * Geographically faithful WGS84 (lat, lon, elevationM) fallback traces for:
 * 1. 榛名山 (Mount Haruna, Gunma Prefectural Route 33 — Lake Haruna downhill -> 5 consecutive hairpins -> Ikaho)
 * 2. 屯門公路 (Hong Kong Tuen Mun Road, Route 9 — Ting Kau -> Sham Tseng -> Tsing Lung Tau -> Tai Lam -> Siu Lam)
 *
 * When GitHub Actions builds the site (or when the user clicks "即時從 OpenStreetMap 更新"),
 * these are automatically superseded by freshly fetched OpenStreetMap Overpass API geometry!
 */

const HARUNA_FALLBACK_GPS: GpsPoint[] = [
  // Lake Haruna start straight (Melody Line)
  { lat: 36.4732, lon: 138.8772, ele: 1098 },
  { lat: 36.4748, lon: 138.8794, ele: 1102 },
  { lat: 36.4765, lon: 138.8818, ele: 1108 },
  { lat: 36.4783, lon: 138.8842, ele: 1114 },
  // Crest & opening high-speed sweeping S-curves
  { lat: 36.4799, lon: 138.8866, ele: 1106 },
  { lat: 36.4810, lon: 138.8891, ele: 1088 },
  { lat: 36.4824, lon: 138.8904, ele: 1070 },
  { lat: 36.4832, lon: 138.8926, ele: 1052 },
  { lat: 36.4846, lon: 138.8935, ele: 1034 },
  { lat: 36.4852, lon: 138.8958, ele: 1015 },
  { lat: 36.4865, lon: 138.8968, ele: 995 },
  // Takane lookout sweeping drop into the 5 hairpins zone
  { lat: 36.4872, lon: 138.8992, ele: 974 },
  // Hairpin 1 (Right-hand switchback)
  { lat: 36.4882, lon: 138.9016, ele: 954 },
  { lat: 36.4888, lon: 138.9025, ele: 944 },
  { lat: 36.4892, lon: 138.9011, ele: 934 },
  // Hairpin 2 (Left-hand switchback)
  { lat: 36.4895, lon: 138.8993, ele: 920 },
  { lat: 36.4901, lon: 138.8988, ele: 910 },
  { lat: 36.4904, lon: 138.9006, ele: 898 },
  // Hairpin 3 (Right-hand switchback)
  { lat: 36.4907, lon: 138.9028, ele: 884 },
  { lat: 36.4913, lon: 138.9033, ele: 874 },
  { lat: 36.4916, lon: 138.9016, ele: 862 },
  // Hairpin 4 (Left-hand switchback)
  { lat: 36.4919, lon: 138.8999, ele: 848 },
  { lat: 36.4925, lon: 138.8996, ele: 838 },
  { lat: 36.4928, lon: 138.9018, ele: 826 },
  // Hairpin 5 (Right-hand switchback exiting toward Ikaho)
  { lat: 36.4932, lon: 138.9041, ele: 812 },
  { lat: 36.4938, lon: 138.9045, ele: 800 },
  { lat: 36.4941, lon: 138.9030, ele: 790 },
  // Final fast downhill sweepers to Ikaho finish line
  { lat: 36.4948, lon: 138.9054, ele: 774 },
  { lat: 36.4945, lon: 138.9078, ele: 758 },
  { lat: 36.4953, lon: 138.9102, ele: 740 },
  { lat: 36.4958, lon: 138.9128, ele: 722 },
];

const TUEN_MUN_ROAD_FALLBACK_GPS: GpsPoint[] = [
  // Ting Kau Viaduct (汀九橋段) heading west along the coast
  { lat: 22.3708, lon: 114.0845, ele: 48 },
  { lat: 22.3704, lon: 114.0802, ele: 52 },
  { lat: 22.3696, lon: 114.0760, ele: 56 },
  // Sham Tseng sweeping S-bends (深井段)
  { lat: 22.3688, lon: 114.0715, ele: 54 },
  { lat: 22.3693, lon: 114.0672, ele: 46 },
  { lat: 22.3682, lon: 114.0630, ele: 42 },
  { lat: 22.3666, lon: 114.0592, ele: 48 },
  // Tsing Lung Tau coastal bends (青龍頭段)
  { lat: 22.3652, lon: 114.0550, ele: 58 },
  { lat: 22.3638, lon: 114.0508, ele: 62 },
  { lat: 22.3629, lon: 114.0462, ele: 54 },
  { lat: 22.3634, lon: 114.0418, ele: 44 },
  // Tai Lam Kok & Bus Interchange coastal curve (大欖角／轉車站段)
  { lat: 22.3642, lon: 114.0372, ele: 38 },
  { lat: 22.3626, lon: 114.0328, ele: 34 },
  { lat: 22.3612, lon: 114.0282, ele: 36 },
  { lat: 22.3616, lon: 114.0235, ele: 42 },
  // Siu Lam Viaduct & So Kwun Wat bends (小欖高架橋段)
  { lat: 22.3634, lon: 114.0188, ele: 48 },
  { lat: 22.3649, lon: 114.0142, ele: 44 },
  { lat: 22.3644, lon: 114.0096, ele: 35 },
  { lat: 22.3658, lon: 114.0052, ele: 28 },
  // Sam Shing -> Tuen Mun approach (三聖／屯門入口)
  { lat: 22.3676, lon: 114.0014, ele: 24 },
  { lat: 22.3694, lon: 113.9980, ele: 22 },
];

export const HARUNA_FALLBACK_3D: { points: Vec3Point[]; realLengthKm: number } = gpsTo3DTrackPoints(
  HARUNA_FALLBACK_GPS,
  OSM_PRESETS.haruna.sampleStepM,
  OSM_PRESETS.haruna.horizontalScale,
  OSM_PRESETS.haruna.elevationScale
);

export const TUEN_MUN_FALLBACK_3D: { points: Vec3Point[]; realLengthKm: number } = gpsTo3DTrackPoints(
  TUEN_MUN_ROAD_FALLBACK_GPS,
  OSM_PRESETS['tuen-mun-road'].sampleStepM,
  OSM_PRESETS['tuen-mun-road'].horizontalScale,
  OSM_PRESETS['tuen-mun-road'].elevationScale
);
