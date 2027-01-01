export type Difficulty = 'easy' | 'normal' | 'hard' | 'expert';
export type TimeOfDay = 'default' | 'morning' | 'evening' | 'night';
export type WeatherMode = 'dry' | 'rain';
export type CameraMode = 'chase' | 'cockpit';
export type TrackDirection = 'forward' | 'reverse';
export type QualityMode = 'ultra' | 'eco';

export type CarTier = 'entry' | 'advanced' | 'sports' | 'supercar' | 'special';
export type CarSilhouette =
  | 'ferrari-f40'
  | 'porsche-930'
  | 'skyline-r32'
  | 'bmw-e30-m3'
  | 'skyline-kpgc10';

export type PartSlot = 'engine' | 'frame' | 'tires' | 'suspension' | 'underbody';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

export type BiomeType =
  | 'ocean-bridge'
  | 'ancient-temple'
  | 'sakura'
  | 'windmill-meadow'
  | 'lake-castle'
  | 'christmas-snow'
  | 'sky-jump'
  | 'starlight-snow'
  | 'bamboo-mist'
  | 'waterfall'
  | 'midnight-harbor'
  | 'moonlit-castle'
  | 'sunny-coast'
  | 'deep-sea'
  | 'candy-land'
  | 'autumn-onsen'
  | 'sunset-flower'
  | 'volcano-ash'
  | 'night-park'
  | 'lunar-base'
  | 'coral-maze'
  | 'cliff-jump'
  | 'neon-cyber'
  | 'cloud-tea'
  | 'aurora-snow'
  | 'sleepless-city'
  | 'mountain-fort'
  | 'ghost-mountain'
  | 'grand-circuit'
  | 'red-canyon'
  | 'lava-volcano'
  | 'golden-metro'
  | 'steel-dock'
  | 'spiral-tower'
  | 'akina-touge';

export interface TrackHazard {
  /** Normalized progress along spline [0, 1] */
  t: number;
  type: 'broken-bridge' | 'narrow-trestle' | 'dirt-slope' | 'construction';
  label: string;
  minSpeedKmh?: number;
}

export interface Vec3Point {
  x: number;
  y: number;
  z: number;
}

export interface MapConfig {
  id: string;
  name: string;
  subtitle: string;
  difficulty: Difficulty;
  biome: BiomeType;
  bidirectional: boolean;
  defaultTime: Exclude<TimeOfDay, 'default'>;
  roadWidth: number;
  /** Target time in seconds for Solo Challenge / unlock */
  targetTimeSec: number;
  wrTimeSec: number;
  wrHolder: string;
  goldDropHint?: string;
  /** Procedural layout archetype */
  layoutType:
    | 'flowing'
    | 'hairpins'
    | 'coastal-sweep'
    | 'circuit'
    | 'spiral-tower'
    | 'akina-five-hairpins'
    | 'cliff-downhill'
    | 'technical-maze'
    | 'custom-points';
  seed: number;
  lengthScale: number;
  elevationScale: number;
  turnIntensity: number;
  hazards: TrackHazard[];
  /** Optional explicit 3D waypoints for custom user maps */
  customPoints?: Vec3Point[];
}

export interface CarStats {
  topSpeed: number;
  accel: number;
  cornering: number;
}

export interface CarUnlockRule {
  type: 'starter' | 'challenge' | 'gift' | 'shards' | 'hidden';
  /** For 'challenge' or 'hidden': required previous car ID */
  requiredCarId?: string;
  /** Track IDs where beating target time unlocks this car */
  challengeMapIds?: string[];
  /** For 'shards': total shards needed */
  shardsNeeded?: number;
  description: string;
}

export interface CarConfig {
  id: string;
  /** Canonical display label (e.g. "Ferrari F40") */
  label: string;
  name: string;
  englishName: string;
  tier: CarTier;
  power: number;
  stats: CarStats;
  silhouette: CarSilhouette;
  /** Public model path under public/models/ (e.g. "/models/ferrari-f40.glb") */
  modelPath: string;
  /** Base automotive paint hex color */
  paintColor: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  /** Real-world vehicle length in meters used for GLB scale normalization */
  targetLength: number;
  defaultColor: string;
  accentColor: string;
  unlockRule: CarUnlockRule;
  glbPath?: string;
}

export type LiveryCategory =
  | '賽車'
  | '帥氣'
  | '和風'
  | '科技'
  | '潮流'
  | '可愛'
  | '美食'
  | '搞怪'
  | '台灣味'
  | '材質'
  | '單色'
  | '拼色'
  | '四季節日'
  | 'KOGFU';

export type LiveryPattern =
  | 'solid'
  | 'two-tone'
  | 'racing-stripes'
  | 'cyber-grid'
  | 'sakura'
  | 'carbon'
  | 'tofu-panda'
  | 'camo'
  | 'flame'
  | 'road-sign'
  | 'taiwan-sticker'
  | 'taiwan-3d'
  | 'boba-tea'
  | 'neon-wave'
  | 'gold-foil'
  | 'sakura-gold'
  | 'checkered'
  | 'lightning';

export interface LiveryConfig {
  id: string;
  name: string;
  category: LiveryCategory;
  rarity: Rarity;
  pattern: LiveryPattern;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  metalness: number;
  roughness: number;
  priceCoins?: number;
  priceDiamonds?: number;
  unlockText?: string;
  freeStarter?: boolean;
}

export interface ExhaustFlameConfig {
  id: string;
  name: string;
  rarity: Rarity;
  innerColor: string;
  outerColor: string;
  sparkColor: string;
  scale: number;
  priceCoins?: number;
  priceDiamonds?: number;
  unlockRaces?: number;
  unlockCheckInDays?: number;
  gachaOnly?: boolean;
  freeStarter?: boolean;
}

export interface LicenseExam {
  id: string;
  grade: 'C' | 'B' | 'A' | 'S' | 'SS' | 'LEGEND';
  title: string;
  requiredLevel: number;
  mapId: string;
  carId: string;
  fixedUpgradeLevel: number;
  targetTimeSec: number;
  rewardDiamonds: number;
  rewardCoins: number;
}

export interface QuestConfig {
  id: string;
  scope: 'daily' | 'weekly';
  title: string;
  target: number;
  metric: 'races' | 'wins' | 'drifts' | 'nitros' | 'perfectExits' | 'upgrades' | 'tourRolls' | 'expertRaces';
  rewardCoins: number;
  rewardDiamonds: number;
}

export interface TourLandmark {
  index: number;
  name: string;
  region: string;
  x: number; // 0..100 map coordinates
  y: number; // 0..100 map coordinates
  rewardType: 'coins' | 'diamonds' | 'parts' | 'gold-token';
  rewardAmount: number;
}

export interface CarUpgrades {
  engine: number; // 0..5
  frame: number; // 0..5
  tires: number; // 0..5
  suspension: number; // 0..5
  underbody: number; // 0..5
}

/** Inventory of parts keyed by `${slot}_${level}` (level 1..5) */
export type PartInventory = Record<string, number>;

export interface PlayerSave {
  version: number;
  nickname: string;
  recoveryCode: string;
  accountBound: boolean;
  level: number;
  xp: number;
  coins: number;
  diamonds: number;
  goldPackTokens: number; // 0..100
  selectedCarId: string;
  unlockedCarIds: string[];
  carShards: Record<string, number>;
  carUpgrades: Record<string, CarUpgrades>;
  equippedLiveryByCar: Record<string, string>;
  unlockedLiveryIds: string[];
  equippedFlameId: string;
  unlockedFlameIds: string[];
  parts: PartInventory;
  passedLicenses: string[];
  bestTimes: Record<string, number>; // key: `${mapId}_${direction}`
  totalRaces: number;
  totalWins: number;
  totalDrifts: number;
  totalPerfectExits: number;
  totalNitros: number;
  gachaPityCounter: number; // 0..30
  freeGachaUsed: boolean;
  checkInStreak: number;
  lastCheckInDate: string;
  questProgress: Record<string, number>;
  claimedQuestIds: string[];
  dailyBonusClaimed: boolean;
  dailyBonusDoubled: boolean;
  tourPosition: number; // 0..39
  tourLaps: number;
  tourDice: number;
  unlockedAchievements: string[];
  settings: {
    sfxVolume: number;
    bgmVolume: number;
    quality: QualityMode;
    bgmTrackIndex: number;
  };
  customMaps: MapConfig[];
}

export interface PaceNote {
  direction: 'left' | 'right' | 'straight' | 'hairpin-left' | 'hairpin-right' | 'hazard';
  label: string;
  distanceM: number;
  severity: 1 | 2 | 3;
}

export interface RaceHudState {
  speedKmh: number;
  gear: number;
  rpm: number;
  rpmRatio: number; // 0..1
  nitro: number; // 0..2 (2 full bars)
  isNitroActive: boolean;
  driftAngleDeg: number;
  isDrifting: boolean;
  countersteerWarning: boolean;
  understeerWarning: boolean;
  slipstreamActive: boolean;
  weightFrontRatio: number; // 0.3..0.72
  cameraMode: CameraMode;
  weather: WeatherMode;
  isBraking: boolean;
  activeCarId: string;
  activeCarLabel: string;
  wheelDebug: null | Record<'FL' | 'FR' | 'RL' | 'RR', [number, number, number]>;
  exitBoostBanner: null | { label: string; bonus: number; timestamp: number };
  elapsedSec: number;
  progress: number; // 0..1
  rank: number;
  totalRacers: number;
  rivalProgress: number;
  paceNote: PaceNote | null;
  resetCooldown: number;
  fps: number;
  finished: boolean;
  finishTimeSec: number | null;
  rivalFinishTimeSec: number | null;
  countdown: number; // 3, 2, 1, 0 (GO)
  wallImpactText: string | null;
  playerMinimapPos: { x: number; z: number };
  rivalMinimapPos: { x: number; z: number };
}

export interface RaceConfig {
  mode: 'solo' | 'license' | 'demo';
  map: MapConfig;
  direction: TrackDirection;
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  carId: string;
  upgrades: CarUpgrades;
  liveryId: string;
  flameId: string;
  aiLevel: number; // 1..8
  licenseExam?: LicenseExam;
}

export interface RaceResult {
  finished: boolean;
  timeSec: number;
  targetTimeSec: number;
  wonAi: boolean;
  beatTarget: boolean;
  isNewRecord: boolean;
  coinsEarned: number;
  diamondsEarned: number;
  xpEarned: number;
  goldTokensEarned: number;
  diceEarned: number;
  droppedPart: { slot: PartSlot; level: number } | null;
  unlockedCarName: string | null;
  passedLicenseTitle: string | null;
  driftCount: number;
  perfectExitCount: number;
  nitroCount: number;
}
