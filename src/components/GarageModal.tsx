import React, { useState } from 'react';
import { Car, Flame, Lock, Palette, Sparkles, Wrench, X } from 'lucide-react';
import { CAR_TIER_LABELS, CARS } from '../data/cars';
import {
  EXHAUST_FLAMES,
  LIVERIES,
  LIVERY_CATEGORIES,
  PART_LEVEL_COLORS,
  PART_SLOTS,
  UPGRADE_PART_COST,
} from '../data/customization';
import { getUpgradesForCar } from '../state/saveManager';
import { CarTier, LiveryCategory, PartSlot, PlayerSave } from '../types/game';

interface GarageModalProps {
  save: PlayerSave;
  onSelectCar: (carId: string) => void;
  onUnlockByShards: (carId: string) => void;
  onUpgradePart: (carId: string, slot: PartSlot) => void;
  onCraftPart: (slot: PartSlot, fromLevel: number) => void;
  onBuyOrEquipLivery: (liveryId: string) => void;
  onBuyOrEquipFlame: (flameId: string) => void;
  onClose: () => void;
}

export const GarageModal: React.FC<GarageModalProps> = ({
  save,
  onSelectCar,
  onUnlockByShards,
  onUpgradePart,
  onCraftPart,
  onBuyOrEquipLivery,
  onBuyOrEquipFlame,
  onClose,
}) => {
  const [tab, setTab] = useState<'cars' | 'tuning' | 'liveries' | 'flames'>('cars');
  const [tierFilter, setTierFilter] = useState<'all' | CarTier>('all');
  const [liveryCat, setLiveryCat] = useState<'all' | 'owned' | LiveryCategory>('all');

  const currentCar = CARS.find((c) => c.id === save.selectedCarId) ?? CARS[0];
  const upgrades = getUpgradesForCar(save, currentCar.id);
  const equippedLivery = save.equippedLiveryByCar[currentCar.id] ?? 'stock-clean';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            <Car size={20} color="#38bdf8" />
            車庫與改裝間 · 目前座駕：{currentCar.name}
          </h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 13 }}>🪙 {save.coins}</span>
            <span style={{ fontSize: 13 }}>💎 {save.diamonds}</span>
            <button className="icon-btn" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          <div className="tab-strip">
            <button className={`tab-btn ${tab === 'cars' ? 'active' : ''}`} onClick={() => setTab('cars')}>
              <Car size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              車輛 ({save.unlockedCarIds.length}/{CARS.length})
            </button>
            <button className={`tab-btn ${tab === 'tuning' ? 'active' : ''}`} onClick={() => setTab('tuning')}>
              <Wrench size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              5 部件改裝 & 合成
            </button>
            <button className={`tab-btn ${tab === 'liveries' ? 'active' : ''}`} onClick={() => setTab('liveries')}>
              <Palette size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              塗裝 ({save.unlockedLiveryIds.length}/{LIVERIES.length})
            </button>
            <button className={`tab-btn ${tab === 'flames' ? 'active' : ''}`} onClick={() => setTab('flames')}>
              <Flame size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              尾焰 ({save.unlockedFlameIds.length}/{EXHAUST_FLAMES.length})
            </button>
          </div>

          {/* TAB 1: 4 CLASSIC CARS */}
          {tab === 'cars' && (
            <>
              <div className="tab-strip">
                <button className={`tab-btn ${tierFilter === 'all' ? 'active' : ''}`} onClick={() => setTierFilter('all')}>
                  全部 {CARS.length} 部經典車
                </button>
                {(['advanced', 'sports', 'supercar'] as CarTier[]).map((t) => (
                  <button
                    key={t}
                    className={`tab-btn ${tierFilter === t ? 'active' : ''}`}
                    onClick={() => setTierFilter(t)}
                  >
                    {CAR_TIER_LABELS[t]}
                  </button>
                ))}
              </div>

              <div className="grid-cards">
                {CARS.filter((c) => tierFilter === 'all' || c.tier === tierFilter).map((car) => {
                  const unlocked = save.unlockedCarIds.includes(car.id);
                  const selected = save.selectedCarId === car.id;
                  const shards = save.carShards[car.id] ?? 0;
                  const canCraftShards =
                    !unlocked && car.unlockRule.type === 'shards' && shards >= (car.unlockRule.shardsNeeded ?? 99);

                  return (
                    <div key={car.id} className={`item-card ${selected ? 'selected' : ''}`}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span
                            style={{
                              width: 14,
                              height: 14,
                              borderRadius: '50%',
                              background: car.defaultColor,
                              border: '2px solid rgba(255,255,255,0.6)',
                            }}
                          />
                          <strong>{unlocked || car.id !== 'hidden-omega' ? car.name : '？？？'}</strong>
                        </div>
                        <span className="pill-tag" style={{ background: 'rgba(255,255,255,0.1)', color: '#fbbf24' }}>
                          {CAR_TIER_LABELS[car.tier]} · 戰力 {car.power}
                        </span>
                      </div>

                      <div style={{ fontSize: 11, color: '#94a3b8' }}>
                        極速 {car.stats.topSpeed} · 加速 {car.stats.accel} · 過彎 {car.stats.cornering}
                      </div>

                      <div style={{ fontSize: 11, color: '#cbd5e1', minHeight: 30 }}>{car.unlockRule.description}</div>

                      {car.unlockRule.type === 'shards' && !unlocked && (
                        <div style={{ fontSize: 11, color: '#38bdf8', fontWeight: 700 }}>
                          碎片進度：{shards} / {car.unlockRule.shardsNeeded}
                        </div>
                      )}

                      {unlocked ? (
                        <button
                          className={selected ? 'btn-primary' : 'btn-secondary'}
                          style={{ padding: '7px 12px', fontSize: 12, justifyContent: 'center' }}
                          onClick={() => onSelectCar(car.id)}
                        >
                          {selected ? '目前駕駛中' : '切換駕駛'}
                        </button>
                      ) : canCraftShards ? (
                        <button
                          className="btn-primary"
                          style={{ padding: '7px 12px', fontSize: 12, justifyContent: 'center' }}
                          onClick={() => onUnlockByShards(car.id)}
                        >
                          <Sparkles size={14} /> 合成解鎖！
                        </button>
                      ) : (
                        <button className="btn-secondary" disabled style={{ padding: '7px 12px', fontSize: 12, justifyContent: 'center' }}>
                          <Lock size={13} /> 未解鎖
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* TAB 2: 5-PART TUNING + 5-FOR-1 CRAFTING */}
          {tab === 'tuning' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="grid-cards">
                {PART_SLOTS.map((meta) => {
                  const curLv = upgrades[meta.slot];
                  const nextLv = curLv + 1;
                  const req = UPGRADE_PART_COST[nextLv];
                  const ownedParts = req ? save.parts[`${meta.slot}_${nextLv}`] ?? 0 : 0;
                  const canUpgrade =
                    curLv < 5 && req && ownedParts >= req.partsRequired && save.coins >= req.coinsRequired;

                  return (
                    <div key={meta.slot} className="item-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>
                          {meta.name}（{meta.english}）
                        </strong>
                        <span className="pill-tag" style={{ background: 'rgba(56,189,248,0.2)', color: '#38bdf8' }}>
                          Lv.{curLv} / 5
                        </span>
                      </div>
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>{meta.summary}</div>
                      <div style={{ fontSize: 12, color: '#4ade80' }}>
                        {curLv === 0 ? '尚未改裝（原廠）' : meta.perLevelEffects(curLv).join(' · ')}
                      </div>

                      {curLv < 5 && req ? (
                        <>
                          <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 4 }}>
                            升級至 Lv.{nextLv}：需 Lv.{nextLv} 套件{' '}
                            <strong style={{ color: ownedParts >= req.partsRequired ? '#4ade80' : '#fb7185' }}>
                              {ownedParts}/{req.partsRequired}
                            </strong>{' '}
                            ＋ 🪙 {req.coinsRequired}
                          </div>
                          <button
                            className={canUpgrade ? 'btn-primary' : 'btn-secondary'}
                            disabled={!canUpgrade}
                            style={{ padding: '7px 12px', fontSize: 12, justifyContent: 'center' }}
                            onClick={() => onUpgradePart(currentCar.id, meta.slot)}
                          >
                            強化升級 Lv.{nextLv}
                          </button>
                        </>
                      ) : (
                        <div className="pill-tag" style={{ background: 'rgba(251,191,36,0.2)', color: '#fbbf24', textAlign: 'center' }}>
                          ✨ 已達滿級 Lv.5
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* 5-for-1 Part Crafting Bench */}
              <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 14, padding: 14 }}>
                <h4 style={{ margin: '0 0 8px 0', fontSize: 14 }}>🧪 套件合成台（5 合 1 進階合成）</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {PART_SLOTS.map((meta) => (
                    <div
                      key={meta.slot}
                      style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12 }}
                    >
                      <span style={{ width: 52, fontWeight: 700 }}>{meta.name}</span>
                      {[1, 2, 3, 4, 5].map((lv) => {
                        const cnt = save.parts[`${meta.slot}_${lv}`] ?? 0;
                        return (
                          <div
                            key={lv}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              background: 'rgba(255,255,255,0.05)',
                              padding: '4px 8px',
                              borderRadius: 8,
                            }}
                          >
                            <span style={{ color: PART_LEVEL_COLORS[lv].color, fontWeight: 700 }}>
                              Lv.{lv}: {cnt}
                            </span>
                            {lv < 5 && (
                              <button
                                className="tab-btn"
                                style={{ padding: '2px 7px', fontSize: 11 }}
                                disabled={cnt < 5}
                                onClick={() => onCraftPart(meta.slot, lv)}
                              >
                                5合1→Lv.{lv + 1}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: LIVERIES */}
          {tab === 'liveries' && (
            <>
              <div className="tab-strip">
                <button className={`tab-btn ${liveryCat === 'all' ? 'active' : ''}`} onClick={() => setLiveryCat('all')}>
                  全部
                </button>
                <button className={`tab-btn ${liveryCat === 'owned' ? 'active' : ''}`} onClick={() => setLiveryCat('owned')}>
                  我的
                </button>
                {LIVERY_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    className={`tab-btn ${liveryCat === cat ? 'active' : ''}`}
                    onClick={() => setLiveryCat(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div className="grid-cards">
                {LIVERIES.filter((l) => {
                  if (liveryCat === 'all') return true;
                  if (liveryCat === 'owned') return save.unlockedLiveryIds.includes(l.id);
                  return l.category === liveryCat;
                }).map((liv) => {
                  const owned = save.unlockedLiveryIds.includes(liv.id);
                  const equipped = equippedLivery === liv.id;
                  return (
                    <div key={liv.id} className={`item-card ${equipped ? 'selected' : ''}`}>
                      <div
                        style={{
                          height: 36,
                          borderRadius: 8,
                          background: `linear-gradient(120deg, ${liv.primaryColor} 35%, ${liv.secondaryColor} 70%, ${liv.accentColor} 100%)`,
                          border: '1px solid rgba(255,255,255,0.2)',
                        }}
                      />
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>{liv.name}</strong>
                        <span className="pill-tag" style={{ background: 'rgba(255,255,255,0.1)', fontSize: 10 }}>
                          {liv.category}
                        </span>
                      </div>
                      {liv.unlockText && <div style={{ fontSize: 11, color: '#94a3b8' }}>{liv.unlockText}</div>}
                      <button
                        className={equipped ? 'btn-primary' : 'btn-secondary'}
                        style={{ padding: '7px 10px', fontSize: 12, justifyContent: 'center' }}
                        onClick={() => onBuyOrEquipLivery(liv.id)}
                      >
                        {equipped
                          ? '已裝備'
                          : owned
                          ? '套用塗裝'
                          : liv.priceCoins
                          ? `🪙 ${liv.priceCoins} 購買`
                          : liv.priceDiamonds
                          ? `💎 ${liv.priceDiamonds} 購買`
                          : '套用'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* TAB 4: 30 EXHAUST FLAMES */}
          {tab === 'flames' && (
            <div className="grid-cards">
              {EXHAUST_FLAMES.map((fl) => {
                const owned = save.unlockedFlameIds.includes(fl.id);
                const equipped = save.equippedFlameId === fl.id;
                const lockedSpecial = !owned && !fl.priceCoins && !fl.priceDiamonds;
                return (
                  <div key={fl.id} className={`item-card ${equipped ? 'selected' : ''}`}>
                    <div
                      style={{
                        height: 26,
                        borderRadius: 8,
                        background: `linear-gradient(90deg, ${fl.innerColor}, ${fl.outerColor}, ${fl.sparkColor})`,
                      }}
                    />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>{fl.name}</strong>
                      <span className="pill-tag" style={{ background: 'rgba(255,255,255,0.09)', fontSize: 10 }}>
                        {fl.rarity.toUpperCase()}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: '#94a3b8' }}>
                      {fl.unlockRaces
                        ? `累計完成 ${fl.unlockRaces} 場解鎖`
                        : fl.unlockCheckInDays
                        ? `連續簽到 ${fl.unlockCheckInDays} 天解鎖`
                        : fl.gachaOnly
                        ? '衝刺抽獎限定傳說尾焰'
                        : '氮氣與高速甩尾展現專屬火焰特效'}
                    </div>
                    <button
                      className={equipped ? 'btn-primary' : 'btn-secondary'}
                      disabled={lockedSpecial}
                      style={{ padding: '7px 10px', fontSize: 12, justifyContent: 'center' }}
                      onClick={() => onBuyOrEquipFlame(fl.id)}
                    >
                      {equipped
                        ? '已裝備'
                        : owned
                        ? '裝備尾焰'
                        : fl.priceCoins
                        ? `🪙 ${fl.priceCoins} 購買`
                        : fl.priceDiamonds
                        ? `💎 ${fl.priceDiamonds} 購買`
                        : '限定解鎖'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
