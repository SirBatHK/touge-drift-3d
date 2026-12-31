import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Car,
  CheckCircle2,
  Compass,
  Eye,
  HelpCircle,
  Map as MapIcon,
  Play,
  Settings,
  ShoppingBag,
  Trophy,
} from 'lucide-react';
import { GarageModal } from './components/GarageModal';
import { MapSelectorModal } from './components/MapSelectorModal';
import { ActiveModalType, ProgressionModals } from './components/ProgressionModals';
import { formatTime, RaceView } from './components/RaceView';
import { CAR_TIER_LABELS, CARS, getCarById } from './data/cars';
import {
  createEmptyUpgrades,
  EXHAUST_FLAMES,
  LIVERIES,
  PART_SLOTS,
  UPGRADE_PART_COST,
} from './data/customization';
import { BUILTIN_MAPS, DIFFICULTY_META, getTotalTrackCount } from './data/maps';
import { QUESTS, TOUR_LANDMARKS, xpNeededForLevel } from './data/progression';
import { audioSynth } from './engine/audioSynth';
import { LobbyShowcase } from './engine/lobbyShowcase';
import {
  applyRaceOutcome,
  createInitialSave,
  evaluateAchievements,
  getUpgradesForCar,
  loadSave,
  persistSave,
} from './state/saveManager';
import {
  LicenseExam,
  MapConfig,
  PartSlot,
  PlayerSave,
  RaceConfig,
  TimeOfDay,
  TrackDirection,
} from './types/game';

export const App: React.FC = () => {
  const [save, setSave] = useState<PlayerSave>(() => loadSave());
  const [activeModal, setActiveModal] = useState<ActiveModalType>(null);
  const [selectedMapId, setSelectedMapId] = useState<string>(BUILTIN_MAPS[0].id);
  const [direction, setDirection] = useState<TrackDirection>('forward');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('default');
  const [aiLevel, setAiLevel] = useState<number>(2);
  const [activeRace, setActiveRace] = useState<RaceConfig | null>(null);
  const [raceRunKey, setRaceRunKey] = useState<number>(0);
  const [toasts, setToasts] = useState<string[]>([]);

  const lobbyCanvasRef = useRef<HTMLDivElement | null>(null);
  const showcaseRef = useRef<LobbyShowcase | null>(null);

  const pushToast = (msg: string) => {
    setToasts((prev) => [...prev.slice(-2), msg]);
    window.setTimeout(() => {
      setToasts((prev) => prev.slice(1));
    }, 3400);
  };

  useEffect(() => {
    persistSave(save);
  }, [save]);

  useEffect(() => {
    audioSynth.setVolumes(save.settings.sfxVolume, save.settings.bgmVolume);
    audioSynth.setTrackIndex(save.settings.bgmTrackIndex);
  }, [save.settings.sfxVolume, save.settings.bgmVolume, save.settings.bgmTrackIndex]);

  // Mount interactive 3D showroom turntable whenever in Lobby
  useEffect(() => {
    if (activeRace) return;
    if (!lobbyCanvasRef.current) return;
    const sc = new LobbyShowcase(lobbyCanvasRef.current, save.settings.quality);
    showcaseRef.current = sc;
    const liveryId = save.equippedLiveryByCar[save.selectedCarId] ?? 'stock-clean';
    sc.setCar(save.selectedCarId, liveryId, save.equippedFlameId, `KGF-${String(save.level).padStart(4, '0')}`);

    return () => {
      sc.dispose();
      showcaseRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRace, save.settings.quality]);

  // Sync turntable car/livery/flame dynamically
  useEffect(() => {
    if (!showcaseRef.current) return;
    const liveryId = save.equippedLiveryByCar[save.selectedCarId] ?? 'stock-clean';
    showcaseRef.current.setCar(
      save.selectedCarId,
      liveryId,
      save.equippedFlameId,
      `KGF-${String(save.level).padStart(4, '0')}`,
      activeModal === 'garage'
    );
  }, [save.selectedCarId, save.equippedLiveryByCar, save.equippedFlameId, save.level, activeModal]);

  const allMaps = [...BUILTIN_MAPS, ...save.customMaps];
  const selectedMap = allMaps.find((m) => m.id === selectedMapId) ?? BUILTIN_MAPS[0];
  const currentCar = getCarById(save.selectedCarId);
  const currentUpgrades = getUpgradesForCar(save, currentCar.id);

  const launchRace = (mode: 'solo' | 'demo') => {
    audioSynth.unlock();
    setActiveModal(null);
    setRaceRunKey((k) => k + 1);
    setActiveRace({
      mode,
      map: selectedMap,
      direction: selectedMap.bidirectional ? direction : 'forward',
      timeOfDay,
      carId: save.selectedCarId,
      upgrades: currentUpgrades,
      liveryId: save.equippedLiveryByCar[save.selectedCarId] ?? 'stock-clean',
      flameId: save.equippedFlameId,
      aiLevel,
    });
  };

  const launchLicense = (exam: LicenseExam) => {
    audioSynth.unlock();
    const map = allMaps.find((m) => m.id === exam.mapId) ?? BUILTIN_MAPS[0];
    setActiveModal(null);
    setRaceRunKey((k) => k + 1);
    setActiveRace({
      mode: 'license',
      map,
      direction: 'forward',
      timeOfDay: 'default',
      carId: exam.carId,
      upgrades: createEmptyUpgrades(exam.fixedUpgradeLevel),
      liveryId: save.equippedLiveryByCar[exam.carId] ?? 'stock-clean',
      flameId: save.equippedFlameId,
      aiLevel: 5,
      licenseExam: exam,
    });
  };

  const incrementQuestMetric = (s: PlayerSave, metric: 'upgrades' | 'tourRolls', amount = 1): PlayerSave => {
    const qp = { ...s.questProgress };
    for (const q of QUESTS) {
      if (q.metric === metric) {
        qp[q.id] = (qp[q.id] ?? 0) + amount;
      }
    }
    return { ...s, questProgress: qp };
  };

  // Garage Handlers
  const handleUpgradePart = (carId: string, slot: PartSlot) => {
    setSave((prev) => {
      const up = getUpgradesForCar(prev, carId);
      const nextLv = up[slot] + 1;
      const req = UPGRADE_PART_COST[nextLv];
      if (!req || nextLv > 5) return prev;
      const key = `${slot}_${nextLv}`;
      const owned = prev.parts[key] ?? 0;
      if (owned < req.partsRequired || prev.coins < req.coinsRequired) return prev;

      const updated = incrementQuestMetric(
        {
          ...prev,
          coins: prev.coins - req.coinsRequired,
          parts: { ...prev.parts, [key]: owned - req.partsRequired },
          carUpgrades: {
            ...prev.carUpgrades,
            [carId]: { ...up, [slot]: nextLv },
          },
        },
        'upgrades'
      );
      pushToast(`🔧 ${PART_SLOTS.find((p) => p.slot === slot)?.name} 強化至 Lv.${nextLv}！`);
      return updated;
    });
  };

  const handleCraftPart = (slot: PartSlot, fromLevel: number) => {
    if (fromLevel >= 5) return;
    setSave((prev) => {
      const fromKey = `${slot}_${fromLevel}`;
      const toKey = `${slot}_${fromLevel + 1}`;
      const cnt = prev.parts[fromKey] ?? 0;
      if (cnt < 5) return prev;
      pushToast(`🧪 合成成功！獲得 Lv.${fromLevel + 1} 套件 ×1`);
      return incrementQuestMetric(
        {
          ...prev,
          parts: {
            ...prev.parts,
            [fromKey]: cnt - 5,
            [toKey]: (prev.parts[toKey] ?? 0) + 1,
          },
        },
        'upgrades'
      );
    });
  };

  const handleBuyOrEquipLivery = (liveryId: string) => {
    const liv = LIVERIES.find((l) => l.id === liveryId);
    if (!liv) return;
    setSave((prev) => {
      const owned = prev.unlockedLiveryIds.includes(liveryId);
      if (owned) {
        pushToast(`🎨 已套用塗裝「${liv.name}」`);
        return {
          ...prev,
          equippedLiveryByCar: { ...prev.equippedLiveryByCar, [prev.selectedCarId]: liveryId },
        };
      }
      if (liv.priceCoins && prev.coins >= liv.priceCoins) {
        pushToast(`🎨 購買並套用「${liv.name}」`);
        return {
          ...prev,
          coins: prev.coins - liv.priceCoins,
          unlockedLiveryIds: [...prev.unlockedLiveryIds, liveryId],
          equippedLiveryByCar: { ...prev.equippedLiveryByCar, [prev.selectedCarId]: liveryId },
        };
      }
      if (liv.priceDiamonds && prev.diamonds >= liv.priceDiamonds) {
        pushToast(`🎨 購買並套用「${liv.name}」`);
        return {
          ...prev,
          diamonds: prev.diamonds - liv.priceDiamonds,
          unlockedLiveryIds: [...prev.unlockedLiveryIds, liveryId],
          equippedLiveryByCar: { ...prev.equippedLiveryByCar, [prev.selectedCarId]: liveryId },
        };
      }
      pushToast('貨幣不足，跑幾場山道賺金幣或鑽石吧！');
      return prev;
    });
  };

  const handleBuyOrEquipFlame = (flameId: string) => {
    const fl = EXHAUST_FLAMES.find((f) => f.id === flameId);
    if (!fl) return;
    setSave((prev) => {
      if (prev.unlockedFlameIds.includes(flameId)) {
        pushToast(`🔥 已裝備尾焰「${fl.name}」`);
        return { ...prev, equippedFlameId: flameId };
      }
      if (fl.priceCoins && prev.coins >= fl.priceCoins) {
        pushToast(`🔥 購買並裝備尾焰「${fl.name}」`);
        return {
          ...prev,
          coins: prev.coins - fl.priceCoins,
          unlockedFlameIds: [...prev.unlockedFlameIds, flameId],
          equippedFlameId: flameId,
        };
      }
      if (fl.priceDiamonds && prev.diamonds >= fl.priceDiamonds) {
        pushToast(`🔥 購買並裝備尾焰「${fl.name}」`);
        return {
          ...prev,
          diamonds: prev.diamonds - fl.priceDiamonds,
          unlockedFlameIds: [...prev.unlockedFlameIds, flameId],
          equippedFlameId: flameId,
        };
      }
      pushToast('貨幣不足！');
      return prev;
    });
  };

  // Gacha
  const handlePullGacha = (count: 1 | 10): string[] => {
    const cost = count === 1 ? (save.freeGachaUsed ? 100 : 0) : 950;
    if (save.diamonds < cost) return ['💎 鑽石不足'];

    const results: string[] = [];
    const shardCars = CARS.filter((c) => c.unlockRule.type === 'shards');
    const gachaFlames = EXHAUST_FLAMES.filter((f) => f.gachaOnly);

    const next: PlayerSave = {
      ...save,
      diamonds: save.diamonds - cost,
      freeGachaUsed: count === 1 ? true : save.freeGachaUsed,
      carShards: { ...save.carShards },
      parts: { ...save.parts },
      unlockedFlameIds: [...save.unlockedFlameIds],
    };

    for (let i = 0; i < count; i++) {
      next.gachaPityCounter += 1;
      const r = Math.random();
      const isPity = next.gachaPityCounter >= 30;
      if (isPity || r < 0.02) {
        next.gachaPityCounter = 0;
        if (!isPity && Math.random() < 0.35) {
          const fl = gachaFlames[Math.floor(Math.random() * gachaFlames.length)];
          if (!next.unlockedFlameIds.includes(fl.id)) {
            next.unlockedFlameIds.push(fl.id);
            results.push(`🔥 傳說尾焰「${fl.name}」`);
          } else {
            next.diamonds += 180;
            results.push(`🔥 重複傳說尾焰（返還 180 💎）`);
          }
        } else {
          const sc = shardCars[Math.floor(Math.random() * shardCars.length)];
          const qty = isPity ? 8 : 5;
          next.carShards[sc.id] = (next.carShards[sc.id] ?? 0) + qty;
          results.push(`🌟 ${sc.name} 碎片 ×${qty}`);
        }
      } else if (r < 0.14) {
        const sc = shardCars[Math.floor(Math.random() * shardCars.length)];
        next.carShards[sc.id] = (next.carShards[sc.id] ?? 0) + 2;
        results.push(`💜 ${sc.name} 碎片 ×2`);
      } else if (r < 0.5) {
        const slot = PART_SLOTS[Math.floor(Math.random() * PART_SLOTS.length)];
        next.parts[`${slot.slot}_3`] = (next.parts[`${slot.slot}_3`] ?? 0) + 2;
        results.push(`🔵 ${slot.name} Lv.3 ×2`);
      } else {
        next.coins += 220;
        results.push(`🪙 金幣 ×220`);
      }
    }

    setSave(next);
    return results;
  };

  // Around-Taiwan Tour Roll
  const handleRollTourDice = () => {
    if (save.tourDice <= 0) {
      return {
        steps: 0,
        landmarkName: TOUR_LANDMARKS[save.tourPosition]?.name ?? '',
        rewardText: '骰子不足，先跑一場比賽拿骰子！',
        completedLap: false,
      };
    }

    const steps = Math.floor(Math.random() * 6) + 1;
    const rawPos = save.tourPosition + steps;
    const completedLap = rawPos >= TOUR_LANDMARKS.length;
    const newPos = rawPos % TOUR_LANDMARKS.length;
    const lm = TOUR_LANDMARKS[newPos];
    const newLaps = save.tourLaps + (completedLap ? 1 : 0);

    const next: PlayerSave = incrementQuestMetric(
      {
        ...save,
        tourDice: save.tourDice - 1,
        tourPosition: newPos,
        tourLaps: newLaps,
        parts: { ...save.parts },
        unlockedLiveryIds: [...save.unlockedLiveryIds],
      },
      'tourRolls'
    );

    let rewardText = '';
    if (lm.rewardType === 'diamonds') {
      next.diamonds += lm.rewardAmount;
      rewardText = `💎 ${lm.rewardAmount}`;
    } else if (lm.rewardType === 'coins') {
      next.coins += lm.rewardAmount;
      rewardText = `🪙 ${lm.rewardAmount}`;
    } else if (lm.rewardType === 'gold-token') {
      next.goldPackTokens += lm.rewardAmount;
      rewardText = `🎁 金包點數 +${lm.rewardAmount}`;
    } else {
      const slot = PART_SLOTS[Math.floor(Math.random() * PART_SLOTS.length)];
      next.parts[`${slot.slot}_2`] = (next.parts[`${slot.slot}_2`] ?? 0) + lm.rewardAmount;
      rewardText = `🔧 ${slot.name} Lv.2 ×${lm.rewardAmount}`;
    }

    if (completedLap) {
      next.diamonds += 100;
      if (newLaps >= 1 && !next.unlockedLiveryIds.includes('tw-road-sign')) {
        next.unlockedLiveryIds.push('tw-road-sign');
        pushToast('🎉 環島 1 圈達成！解鎖「公路路標」塗裝');
      }
      if (newLaps >= 3 && !next.unlockedLiveryIds.includes('tw-stickers')) {
        next.unlockedLiveryIds.push('tw-stickers');
        pushToast('🎉 環島 3 圈達成！解鎖「環島貼紙」塗裝');
      }
      if (newLaps >= 5 && !next.unlockedLiveryIds.includes('tw-3d-gold')) {
        next.unlockedLiveryIds.push('tw-3d-gold');
        pushToast('🎉 環島 5 圈達成！解鎖「立體台灣」傳說塗裝');
      }
    }

    setSave(evaluateAchievements(next).save);
    return {
      steps,
      landmarkName: lm.name,
      rewardText,
      completedLap,
    };
  };

  if (activeRace) {
    return (
      <RaceView
        key={raceRunKey}
        config={activeRace}
        quality={save.settings.quality}
        sfxVolume={save.settings.sfxVolume}
        bgmVolume={save.settings.bgmVolume}
        plateText={`KGF-${String(save.level).padStart(4, '0')}`}
        onVolumeChange={(sfx, bgm) =>
          setSave((prev) => ({
            ...prev,
            settings: { ...prev.settings, sfxVolume: sfx, bgmVolume: bgm },
          }))
        }
        onRaceFinished={(raw) => {
          const outcome = applyRaceOutcome(save, activeRace, raw);
          setSave(outcome.nextSave);
          outcome.newlyUnlockedAch.forEach((a) => pushToast(`🏆 成就解鎖：${a}`));
          return outcome.result;
        }}
        onRestart={() => setRaceRunKey((k) => k + 1)}
        onExit={() => setActiveRace(null)}
      />
    );
  }

  const totalTracks = getTotalTrackCount(allMaps);
  const diffMeta = DIFFICULTY_META[selectedMap.difficulty];

  return (
    <div className="app-root">
      {/* Persistent 3D Turntable Background */}
      <div ref={lobbyCanvasRef} className="canvas-host" />

      {/* Mobile Portrait Orientation Prompt */}
      <div className="portrait-warning">
        <div style={{ fontSize: 42 }}>📱🔄</div>
        <h3 style={{ margin: 0 }}>請將手機轉為橫向遊玩</h3>
        <p style={{ margin: 0, color: '#94a3b8', fontSize: 13 }}>
          《山道甩尾 3D》採用橫向視野與雙拇指甩尾操作，橫放螢幕體驗最佳！
        </p>
      </div>

      {/* Achievement & Action Toasts */}
      <div className="toast-stack">
        {toasts.map((t, i) => (
          <div key={i} className="toast-pill">
            {t}
          </div>
        ))}
      </div>

      {/* Lobby HUD */}
      <div className="lobby-overlay">
        <div>
          <div className="top-bar">
            <div className="brand-cluster">
              <div className="brand-badge">山道甩尾 3D</div>
              <div className="driver-pill">
                <span className="driver-level">LV.{save.level}</span>
                <strong>{save.nickname}</strong>
                <span style={{ fontSize: 11, color: '#94a3b8' }}>
                  XP {save.xp}/{xpNeededForLevel(save.level)}
                </span>
              </div>
            </div>

            <div className="currency-bar">
              <div className="currency-pill">🪙 {save.coins.toLocaleString()}</div>
              <div className="currency-pill">💎 {save.diamonds.toLocaleString()}</div>
              <div className="currency-pill">🎁 {save.goldPackTokens}/100</div>
              <button className="icon-btn" onClick={() => setActiveModal('settings')}>
                <Settings size={16} /> 設定
              </button>
            </div>
          </div>

          <div className="quick-nav">
            <button className="quick-chip" onClick={() => setActiveModal('quests')}>
              <CheckCircle2 size={15} color="#4ade80" /> 任務
              <span className="badge">限時 2×</span>
            </button>
            <button className="quick-chip" onClick={() => setActiveModal('tour')}>
              <Compass size={15} color="#34d399" /> 環島活動
              {save.tourDice > 0 && <span className="badge">🎲 {save.tourDice}</span>}
            </button>
            <button className="quick-chip" onClick={() => setActiveModal('shop')}>
              <ShoppingBag size={15} color="#ff9900" /> 商城抽獎
            </button>
            <button className="quick-chip" onClick={() => setActiveModal('licenses')}>
              <Award size={15} color="#fbbf24" /> 駕照 ({save.passedLicenses.length}/6)
            </button>
            <button className="quick-chip" onClick={() => setActiveModal('achievements')}>
              <Trophy size={15} color="#f472b6" /> 成就 ({save.unlockedAchievements.length})
            </button>
            <button className="quick-chip" onClick={() => setActiveModal('help')}>
              <HelpCircle size={15} color="#38bdf8" /> 怎麼玩
            </button>
          </div>
        </div>

        {/* Middle Showroom Cards */}
        <div className="lobby-middle">
          <div className="car-spotlight-card">
            <h2>
              {currentCar.name}
              <span className="pill-tag" style={{ background: 'rgba(255,255,255,0.1)', color: '#fbbf24', fontSize: 11 }}>
                {CAR_TIER_LABELS[currentCar.tier]}
              </span>
            </h2>
            <div className="sub">
              {currentCar.englishName} · 總戰力 {currentCar.power + Object.values(currentUpgrades).reduce((a, b) => a + b * 2, 0)}
            </div>
            <div className="stat-row">
              <span style={{ width: 32 }}>極速</span>
              <div className="stat-bar-track">
                <div className="stat-bar-fill" style={{ width: `${Math.min(100, (currentCar.stats.topSpeed - 85) * 3 + currentUpgrades.engine * 4)}%` }} />
              </div>
              <span>{currentCar.stats.topSpeed}</span>
            </div>
            <div className="stat-row">
              <span style={{ width: 32 }}>加速</span>
              <div className="stat-bar-track">
                <div className="stat-bar-fill" style={{ width: `${Math.min(100, (currentCar.stats.accel - 85) * 3 + currentUpgrades.engine * 4)}%` }} />
              </div>
              <span>{currentCar.stats.accel}</span>
            </div>
            <div className="stat-row">
              <span style={{ width: 32 }}>過彎</span>
              <div className="stat-bar-track">
                <div className="stat-bar-fill" style={{ width: `${Math.min(100, (currentCar.stats.cornering - 85) * 3 + currentUpgrades.tires * 4)}%` }} />
              </div>
              <span>{currentCar.stats.cornering}</span>
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 8 }}>
              拖曳螢幕可 360° 旋轉賞車 · 改裝總計 Lv.{Object.values(currentUpgrades).reduce((a, b) => a + b, 0)}/25
            </div>
          </div>

          <div className="selected-map-card">
            <div style={{ fontSize: 11, color: '#94a3b8' }}>目前賽道（共 {allMaps.length} 圖 / {totalTracks} 賽道）</div>
            <div style={{ fontSize: 20, fontWeight: 900, marginTop: 2 }}>{selectedMap.name}</div>
            <div style={{ marginTop: 4, display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
              <span className="pill-tag" style={{ background: diffMeta.badgeBg, color: diffMeta.color }}>
                {diffMeta.label}
              </span>
              <span className="pill-tag" style={{ background: 'rgba(255,255,255,0.1)' }}>
                {selectedMap.bidirectional ? (direction === 'reverse' ? '反向' : '正向') : '單向下坡'}
              </span>
              <span className="pill-tag" style={{ background: 'rgba(56,189,248,0.18)', color: '#38bdf8' }}>
                AI Lv.{aiLevel}
              </span>
            </div>
            <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 6 }}>
              目標 {formatTime(selectedMap.targetTimeSec)} · WR {formatTime(selectedMap.wrTimeSec)}
            </div>
          </div>
        </div>

        {/* Bottom Dock */}
        <div className="bottom-dock">
          <div className="dock-left">
            <button className="btn-secondary" onClick={() => setActiveModal('garage')}>
              <Car size={17} color="#38bdf8" /> 車庫 / 改裝 / 外觀
            </button>
            <button className="btn-secondary" onClick={() => setActiveModal('maps')}>
              <MapIcon size={17} color="#fbbf24" /> 選擇賽道 ({allMaps.length}圖)
            </button>
            <button className="btn-secondary" onClick={() => launchRace('demo')}>
              <Eye size={17} /> 看示範
            </button>
          </div>

          <button className="btn-primary" onClick={() => launchRace('solo')}>
            <Play size={18} /> 單人挑戰
          </button>
        </div>
      </div>

      {/* Modals */}
      {activeModal === 'maps' && (
        <MapSelectorModal
          save={save}
          selectedMapId={selectedMapId}
          direction={direction}
          timeOfDay={timeOfDay}
          aiLevel={aiLevel}
          onSelectMap={setSelectedMapId}
          onChangeDirection={setDirection}
          onChangeTimeOfDay={setTimeOfDay}
          onChangeAiLevel={setAiLevel}
          onAddCustomMap={(m: MapConfig) => {
            setSave((prev) => ({
              ...prev,
              customMaps: [...prev.customMaps.filter((x) => x.id !== m.id), m],
            }));
            pushToast(`🗺️ 已匯入自訂地圖「${m.name}」！`);
          }}
          onStartRace={(mode) => launchRace(mode)}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'garage' && (
        <GarageModal
          save={save}
          onSelectCar={(id) => {
            setSave((prev) => ({ ...prev, selectedCarId: id }));
            pushToast(`🏎️ 已切換座駕：${getCarById(id).name}`);
          }}
          onUnlockByShards={(carId) => {
            const car = getCarById(carId);
            const needed = car.unlockRule.shardsNeeded ?? 25;
            setSave((prev) => {
              const cur = prev.carShards[carId] ?? 0;
              if (cur < needed || prev.unlockedCarIds.includes(carId)) return prev;
              pushToast(`🎉 碎片合成解鎖「${car.name}」！`);
              return evaluateAchievements({
                ...prev,
                carShards: { ...prev.carShards, [carId]: cur - needed },
                unlockedCarIds: [...prev.unlockedCarIds, carId],
                selectedCarId: carId,
              }).save;
            });
          }}
          onUpgradePart={handleUpgradePart}
          onCraftPart={handleCraftPart}
          onBuyOrEquipLivery={handleBuyOrEquipLivery}
          onBuyOrEquipFlame={handleBuyOrEquipFlame}
          onClose={() => setActiveModal(null)}
        />
      )}

      <ProgressionModals
        activeModal={activeModal}
        save={save}
        onStartLicense={launchLicense}
        onClaimQuest={(qid) => {
          const q = QUESTS.find((x) => x.id === qid);
          if (!q) return;
          setSave((prev) => {
            if (prev.claimedQuestIds.includes(qid)) return prev;
            if ((prev.questProgress[qid] ?? 0) < q.target) return prev;
            pushToast(`✅ 領取任務獎勵：🪙 ${q.rewardCoins} ＋ 💎 ${q.rewardDiamonds * 2}`);
            return {
              ...prev,
              coins: prev.coins + q.rewardCoins,
              diamonds: prev.diamonds + q.rewardDiamonds * 2,
              claimedQuestIds: [...prev.claimedQuestIds, qid],
            };
          });
        }}
        onDailyCheckIn={() => {
          const today = new Date().toISOString().slice(0, 10);
          setSave((prev) => {
            if (prev.lastCheckInDate === today) return prev;
            const streak = prev.checkInStreak + 1;
            const flames = [...prev.unlockedFlameIds];
            if (streak >= 7 && !flames.includes('flame-royal')) {
              flames.push('flame-royal');
              pushToast('🔥 連簽 7 天解鎖傳說尾焰「皇家紫金」！');
            } else {
              pushToast(`📅 簽到成功（第 ${streak} 天）！獲得 🪙 300 ＋ 💎 40`);
            }
            return {
              ...prev,
              checkInStreak: streak,
              lastCheckInDate: today,
              coins: prev.coins + 300,
              diamonds: prev.diamonds + 40,
              unlockedFlameIds: flames,
            };
          });
        }}
        onClaimDailyAllBonus={(doubleIt) => {
          setSave((prev) => {
            if (doubleIt && prev.dailyBonusDoubled) return prev;
            if (!doubleIt && prev.dailyBonusClaimed) return prev;
            pushToast(`🎁 領取每日完勝寶箱：🪙 800 ＋ 💎 60！`);
            return {
              ...prev,
              coins: prev.coins + 800,
              diamonds: prev.diamonds + 60,
              dailyBonusClaimed: doubleIt ? prev.dailyBonusClaimed : true,
              dailyBonusDoubled: doubleIt ? true : prev.dailyBonusDoubled,
            };
          });
        }}
        onPullGacha={handlePullGacha}
        onClaimGoldPack={() => {
          if (save.goldPackTokens < 100) return '點數不足 100';
          const nextParts = { ...save.parts };
          const dropped: string[] = [];
          for (let i = 0; i < 3; i++) {
            const slot = PART_SLOTS[Math.floor(Math.random() * PART_SLOTS.length)];
            const lv = Math.random() < 0.35 ? 5 : 4;
            nextParts[`${slot.slot}_${lv}`] = (nextParts[`${slot.slot}_${lv}`] ?? 0) + 1;
            dropped.push(`${slot.name} Lv.${lv}`);
          }
          setSave((prev) => ({
            ...prev,
            goldPackTokens: Math.max(0, prev.goldPackTokens - 100),
            parts: nextParts,
          }));
          return `🎁 開啟金色套件包獲得：${dropped.join('、')}`;
        }}
        onRollTourDice={handleRollTourDice}
        onUpdateSettings={(patch) =>
          setSave((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }))
        }
        onBindProfile={(nickname) => {
          setSave((prev) => {
            const unlocked = [...prev.unlockedCarIds];
            if (!unlocked.includes('shanshen86')) {
              unlocked.push('shanshen86');
              pushToast('🎉 檔案綁定成功！免費獲得傳說名車「山神 86」！');
            } else {
              pushToast(`🪪 車手暱稱已更新為「${nickname}」`);
            }
            return evaluateAchievements({
              ...prev,
              nickname,
              accountBound: true,
              unlockedCarIds: unlocked,
            }).save;
          });
        }}
        onImportSave={(restored) => {
          setSave(restored);
          pushToast('🔑 已透過找回碼還原進度！');
        }}
        onResetSave={() => {
          const fresh = createInitialSave();
          setSave(fresh);
          pushToast('存檔已重設');
        }}
        onClose={() => setActiveModal(null)}
      />
    </div>
  );
};
