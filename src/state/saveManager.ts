import { CARS } from '../data/cars';
import { createEmptyUpgrades, EXHAUST_FLAMES, LIVERIES, PART_SLOTS } from '../data/customization';
import { DIFFICULTY_META } from '../data/maps';
import { ACHIEVEMENTS, QUESTS, xpNeededForLevel } from '../data/progression';
import { PartSlot, PlayerSave, RaceConfig, RaceResult } from '../types/game';

const STORAGE_KEY = 'touge_drift_3d_save_v1';

function generateRecoveryCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = () =>
    Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `${seg()}-${seg()}`;
}

export function createInitialSave(): PlayerSave {
  const starterIds = CARS.map((c) => c.id);
  return {
    version: 1,
    nickname: '山道新人',
    recoveryCode: generateRecoveryCode(),
    accountBound: false,
    level: 1,
    xp: 0,
    coins: 500,
    diamonds: 120,
    goldPackTokens: 0,
    selectedCarId: starterIds[0],
    unlockedCarIds: starterIds,
    carShards: {},
    carUpgrades: Object.fromEntries(starterIds.map((id) => [id, createEmptyUpgrades(0)])),
    equippedLiveryByCar: Object.fromEntries(starterIds.map((id) => [id, 'stock-clean'])),
    unlockedLiveryIds: LIVERIES.filter((l) => l.freeStarter).map((l) => l.id),
    equippedFlameId: 'flame-stock',
    unlockedFlameIds: EXHAUST_FLAMES.filter((f) => f.freeStarter).map((f) => f.id),
    parts: {
      engine_1: 6,
      tires_1: 6,
      suspension_1: 4,
      frame_1: 4,
      underbody_1: 4,
    },
    passedLicenses: [],
    bestTimes: {},
    totalRaces: 0,
    totalWins: 0,
    totalDrifts: 0,
    totalPerfectExits: 0,
    totalNitros: 0,
    gachaPityCounter: 0,
    freeGachaUsed: false,
    checkInStreak: 0,
    lastCheckInDate: '',
    questProgress: {},
    claimedQuestIds: [],
    dailyBonusClaimed: false,
    dailyBonusDoubled: false,
    tourPosition: 0,
    tourLaps: 0,
    tourDice: 2,
    unlockedAchievements: [],
    settings: {
      sfxVolume: 70,
      bgmVolume: 70,
      quality: 'ultra',
      bgmTrackIndex: 0,
    },
    customMaps: [],
  };
}

export function loadSave(): PlayerSave {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialSave();
    const parsed = JSON.parse(raw) as Partial<PlayerSave>;
    const defaults = createInitialSave();
    const validIds = new Set(CARS.map((c) => c.id));
    const selectedCarId =
      parsed.selectedCarId && validIds.has(parsed.selectedCarId)
        ? parsed.selectedCarId
        : defaults.selectedCarId;
    const unlockedCarIds = Array.from(
      new Set([
        ...defaults.unlockedCarIds,
        ...(parsed.unlockedCarIds ?? []).filter((id) => validIds.has(id)),
      ])
    );
    return {
      ...defaults,
      ...parsed,
      selectedCarId,
      unlockedCarIds,
      settings: {
        ...defaults.settings,
        ...(parsed.settings ?? {}),
      },
    };
  } catch {
    return createInitialSave();
  }
}

export function persistSave(save: PlayerSave): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore quota errors
  }
}

/**
 * Encodes the player's save into a portable Recovery Transfer String
 * so players can restore progress across browsers without any backend login.
 */
export function exportSaveCode(save: PlayerSave): string {
  const json = JSON.stringify(save);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return `TDRIFT1:${btoa(bin)}`;
}

export function importSaveCode(code: string): PlayerSave {
  const trimmed = code.trim();
  if (!trimmed.startsWith('TDRIFT1:')) {
    throw new Error('無效的存檔移轉碼（須以 TDRIFT1: 開頭）');
  }
  const bin = atob(trimmed.slice('TDRIFT1:'.length));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<PlayerSave>;
  if (!parsed || typeof parsed.nickname !== 'string') {
    throw new Error('存檔內容格式錯誤');
  }
  return {
    ...createInitialSave(),
    ...parsed,
    settings: {
      ...createInitialSave().settings,
      ...(parsed.settings ?? {}),
    },
  };
}

export function getUpgradesForCar(save: PlayerSave, carId: string) {
  return save.carUpgrades[carId] ?? createEmptyUpgrades(0);
}

export function evaluateAchievements(save: PlayerSave): { save: PlayerSave; newlyUnlocked: string[] } {
  const next = { ...save, unlockedAchievements: [...save.unlockedAchievements] };
  const newlyUnlocked: string[] = [];

  const check = (id: string, cond: boolean) => {
    if (cond && !next.unlockedAchievements.includes(id)) {
      next.unlockedAchievements.push(id);
      const meta = ACHIEVEMENTS.find((a) => a.id === id);
      if (meta) {
        next.diamonds += meta.rewardDiamonds;
        newlyUnlocked.push(`${meta.name} (+${meta.rewardDiamonds} 💎)`);
      }
    }
  };

  check('ach-first', next.totalRaces >= 1);
  check('ach-win1', next.totalWins >= 1);
  check('ach-perfect10', next.totalPerfectExits >= 10);
  check('ach-cars5', next.unlockedCarIds.length >= 5);
  check('ach-cars12', next.unlockedCarIds.length >= 12);
  check('ach-tour1', next.tourLaps >= 1);
  check('ach-akina', Object.keys(next.bestTimes).some((k) => k.startsWith('haruna_')));
  check('ach-spiral', Object.keys(next.bestTimes).some((k) => k.startsWith('tuen-mun-road_')));
  check('ach-lic-c', next.passedLicenses.includes('lic-c'));
  check('ach-lic-legend', next.passedLicenses.includes('lic-legend'));

  return { save: next, newlyUnlocked };
}

export function applyRaceOutcome(
  save: PlayerSave,
  config: RaceConfig,
  raw: {
    timeSec: number;
    wonAi: boolean;
    driftCount: number;
    perfectExitCount: number;
    nitroCount: number;
  }
): { nextSave: PlayerSave; result: RaceResult; newlyUnlockedAch: string[] } {
  const diffMeta = DIFFICULTY_META[config.map.difficulty];
  const targetTimeSec = config.licenseExam ? config.licenseExam.targetTimeSec : config.map.targetTimeSec;
  const beatTarget = raw.timeSec <= targetTimeSec;
  const key = `${config.map.id}_${config.direction}`;
  const prevBest = save.bestTimes[key];
  const isNewRecord = prevBest === undefined || raw.timeSec < prevBest;

  // Demo mode grants no progression rewards
  if (config.mode === 'demo') {
    return {
      nextSave: save,
      newlyUnlockedAch: [],
      result: {
        finished: true,
        timeSec: raw.timeSec,
        targetTimeSec,
        wonAi: true,
        beatTarget,
        isNewRecord: false,
        coinsEarned: 0,
        diamondsEarned: 0,
        xpEarned: 0,
        goldTokensEarned: 0,
        diceEarned: 0,
        droppedPart: null,
        unlockedCarName: null,
        passedLicenseTitle: null,
        driftCount: raw.driftCount,
        perfectExitCount: raw.perfectExitCount,
        nitroCount: raw.nitroCount,
      },
    };
  }

  let coinsEarned = Math.round((140 + config.aiLevel * 28) * diffMeta.rewardMult + (raw.wonAi ? 80 : 0));
  let diamondsEarned = isNewRecord ? 15 : 5;
  const xpEarned = Math.round(28 * diffMeta.rewardMult + (raw.wonAi ? 14 : 0));
  const goldTokensEarned = Math.round(8 * diffMeta.rewardMult);
  const diceEarned = 1;

  // Random part drop scaled by track difficulty
  const slotList: PartSlot[] = PART_SLOTS.map((p) => p.slot);
  const droppedSlot = slotList[Math.floor(Math.random() * slotList.length)];
  const r = Math.random();
  const droppedLevel =
    r < diffMeta.goldPartChance * 0.25
      ? 5
      : r < diffMeta.goldPartChance
      ? 4
      : r < 0.42
      ? 3
      : r < 0.74
      ? 2
      : 1;

  const next: PlayerSave = {
    ...save,
    bestTimes: isNewRecord ? { ...save.bestTimes, [key]: raw.timeSec } : save.bestTimes,
    parts: {
      ...save.parts,
      [`${droppedSlot}_${droppedLevel}`]: (save.parts[`${droppedSlot}_${droppedLevel}`] ?? 0) + 1,
    },
    unlockedCarIds: [...save.unlockedCarIds],
    passedLicenses: [...save.passedLicenses],
    unlockedFlameIds: [...save.unlockedFlameIds],
    questProgress: { ...save.questProgress },
    totalRaces: save.totalRaces + 1,
    totalWins: save.totalWins + (raw.wonAi ? 1 : 0),
    totalDrifts: save.totalDrifts + raw.driftCount,
    totalPerfectExits: save.totalPerfectExits + raw.perfectExitCount,
    totalNitros: save.totalNitros + raw.nitroCount,
    tourDice: save.tourDice + diceEarned,
    goldPackTokens: save.goldPackTokens + goldTokensEarned,
  };

  // Update quest counters
  for (const q of QUESTS) {
    let delta = 0;
    if (q.metric === 'races') delta = 1;
    else if (q.metric === 'wins' && raw.wonAi) delta = 1;
    else if (q.metric === 'drifts') delta = raw.driftCount;
    else if (q.metric === 'nitros') delta = raw.nitroCount;
    else if (q.metric === 'perfectExits') delta = raw.perfectExitCount;
    else if (q.metric === 'expertRaces' && config.map.difficulty === 'expert') delta = 1;
    if (delta > 0) {
      next.questProgress[q.id] = (next.questProgress[q.id] ?? 0) + delta;
    }
  }

  // Check car unlock ladder (beat target time with required car on either of its 2 challenge maps)
  let unlockedCarName: string | null = null;
  if (beatTarget && config.mode === 'solo') {
    for (const c of CARS) {
      if (next.unlockedCarIds.includes(c.id)) continue;
      if (
        (c.unlockRule.type === 'challenge' || c.unlockRule.type === 'hidden') &&
        c.unlockRule.requiredCarId === config.carId &&
        c.unlockRule.challengeMapIds?.includes(config.map.id)
      ) {
        next.unlockedCarIds.push(c.id);
        unlockedCarName = c.name === '？？？' ? '隱藏超跑・極影 Ω' : c.name;
        break;
      }
    }
  }

  // Check License Exam pass
  let passedLicenseTitle: string | null = null;
  if (config.mode === 'license' && config.licenseExam && beatTarget) {
    if (!next.passedLicenses.includes(config.licenseExam.id)) {
      next.passedLicenses.push(config.licenseExam.id);
      coinsEarned += config.licenseExam.rewardCoins;
      diamondsEarned += config.licenseExam.rewardDiamonds;
      passedLicenseTitle = config.licenseExam.title;
    }
  }

  // Check race milestone exhaust flames
  for (const fl of EXHAUST_FLAMES) {
    if (fl.unlockRaces && next.totalRaces >= fl.unlockRaces && !next.unlockedFlameIds.includes(fl.id)) {
      next.unlockedFlameIds.push(fl.id);
    }
  }

  // Apply XP & Level ups
  next.xp += xpEarned;
  while (next.xp >= xpNeededForLevel(next.level)) {
    next.xp -= xpNeededForLevel(next.level);
    next.level += 1;
    coinsEarned += 200; // Level-up bonus!
  }

  next.coins += coinsEarned;
  next.diamonds += diamondsEarned;

  const evaluated = evaluateAchievements(next);

  return {
    nextSave: evaluated.save,
    newlyUnlockedAch: evaluated.newlyUnlocked,
    result: {
      finished: true,
      timeSec: raw.timeSec,
      targetTimeSec,
      wonAi: raw.wonAi,
      beatTarget,
      isNewRecord,
      coinsEarned,
      diamondsEarned,
      xpEarned,
      goldTokensEarned,
      diceEarned,
      droppedPart: { slot: droppedSlot, level: droppedLevel },
      unlockedCarName,
      passedLicenseTitle,
      driftCount: raw.driftCount,
      perfectExitCount: raw.perfectExitCount,
      nitroCount: raw.nitroCount,
    },
  };
}
