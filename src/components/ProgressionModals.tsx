import React, { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Compass,
  Dice5,
  Gift,
  HelpCircle,
  Music,
  Settings,
  ShoppingBag,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { CARS } from '../data/cars';
import { BUILTIN_MAPS } from '../data/maps';
import { ACHIEVEMENTS, LICENSE_EXAMS, QUESTS, TOUR_LANDMARKS } from '../data/progression';
import { audioSynth, BGM_TRACKS } from '../engine/audioSynth';
import { exportSaveCode, importSaveCode } from '../state/saveManager';
import { LicenseExam, PlayerSave, QualityMode } from '../types/game';
import { formatTime } from './RaceView';

export type ActiveModalType =
  | null
  | 'maps'
  | 'garage'
  | 'licenses'
  | 'quests'
  | 'shop'
  | 'tour'
  | 'achievements'
  | 'help'
  | 'settings';

interface ProgressionModalsProps {
  activeModal: ActiveModalType;
  save: PlayerSave;
  onStartLicense: (exam: LicenseExam) => void;
  onClaimQuest: (questId: string) => void;
  onDailyCheckIn: () => void;
  onClaimDailyAllBonus: (doubleIt: boolean) => void;
  onPullGacha: (count: 1 | 10) => string[];
  onClaimGoldPack: () => string;
  onRollTourDice: () => { steps: number; landmarkName: string; rewardText: string; completedLap: boolean };
  onUpdateSettings: (patch: Partial<PlayerSave['settings']>) => void;
  onBindProfile: (nickname: string) => void;
  onImportSave: (save: PlayerSave) => void;
  onResetSave: () => void;
  onClose: () => void;
}

export const ProgressionModals: React.FC<ProgressionModalsProps> = ({
  activeModal,
  save,
  onStartLicense,
  onClaimQuest,
  onDailyCheckIn,
  onClaimDailyAllBonus,
  onPullGacha,
  onClaimGoldPack,
  onRollTourDice,
  onUpdateSettings,
  onBindProfile,
  onImportSave,
  onResetSave,
  onClose,
}) => {
  const [questTab, setQuestTab] = useState<'daily' | 'weekly'>('daily');
  const [gachaResults, setGachaResults] = useState<string[]>([]);
  const [tourLog, setTourLog] = useState<string>('每跑完一場比賽獲得 1 顆骰子，繞完台灣 40 地標可拿 100 鑽石與限定塗裝！');
  const [nickDraft, setNickDraft] = useState(save.nickname);
  const [importDraft, setImportDraft] = useState('');
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [customMusicName, setCustomMusicName] = useState<string | null>(null);

  if (
    !activeModal ||
    activeModal === 'maps' ||
    activeModal === 'garage'
  ) {
    return null;
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const checkedInToday = save.lastCheckInDate === todayStr;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        {/* === LICENSES === */}
        {activeModal === 'licenses' && (
          <>
            <div className="modal-header">
              <h3>
                <Award size={20} color="#fbbf24" /> 駕照考驗（統一指定車輛與改裝等級）
              </h3>
              <button className="icon-btn" onClick={onClose}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <div className="grid-cards">
                {LICENSE_EXAMS.map((exam) => {
                  const passed = save.passedLicenses.includes(exam.id);
                  const unlocked = save.level >= exam.requiredLevel;
                  const map = BUILTIN_MAPS.find((m) => m.id === exam.mapId);
                  const car = CARS.find((c) => c.id === exam.carId);
                  return (
                    <div key={exam.id} className={`item-card ${passed ? 'selected' : ''}`}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>{exam.grade} 級 · {exam.title}</strong>
                        <span
                          className="pill-tag"
                          style={{
                            background: passed ? 'rgba(74,222,128,0.2)' : 'rgba(255,255,255,0.1)',
                            color: passed ? '#4ade80' : '#fbbf24',
                          }}
                        >
                          {passed ? '已合格' : `需 Lv.${exam.requiredLevel}`}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                        賽道：{map?.name} · 車輛：{car?.name}（全 Lv.{exam.fixedUpgradeLevel}）
                      </div>
                      <div style={{ fontSize: 12, color: '#38bdf8' }}>
                        合格目標：≤ {formatTime(exam.targetTimeSec)}
                      </div>
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>
                        獎勵：💎 {exam.rewardDiamonds} ＋ 🪙 {exam.rewardCoins}
                      </div>
                      <button
                        className={unlocked ? 'btn-primary' : 'btn-secondary'}
                        disabled={!unlocked}
                        style={{ padding: '8px 12px', fontSize: 13, justifyContent: 'center' }}
                        onClick={() => onStartLicense(exam)}
                      >
                        {unlocked ? (passed ? '重新挑戰' : '開始考試') : `車手等級 Lv.${exam.requiredLevel} 開放`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* === QUESTS & 7-DAY CHECK-IN === */}
        {activeModal === 'quests' && (
          <>
            <div className="modal-header">
              <h3>
                <CheckCircle2 size={20} color="#4ade80" /> 任務與七日簽到（限時雙倍鑽石）
              </h3>
              <button className="icon-btn" onClick={onClose}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div
                style={{
                  background: 'rgba(255,61,104,0.12)',
                  border: '1px solid rgba(255,61,104,0.35)',
                  borderRadius: 14,
                  padding: 12,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <div>
                  <strong>📅 七日連續簽到（目前第 {save.checkInStreak} 天）</strong>
                  <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                    每日簽到領 🪙 300 ＋ 💎 40；滿 7 天解鎖傳說尾焰「皇家紫金」！
                  </div>
                </div>
                <button
                  className="btn-primary"
                  disabled={checkedInToday}
                  style={{ padding: '8px 16px', fontSize: 13 }}
                  onClick={onDailyCheckIn}
                >
                  {checkedInToday ? '今日已簽到 ✓' : '立即簽到'}
                </button>
              </div>

              <div className="tab-strip" style={{ marginBottom: 0 }}>
                <button className={`tab-btn ${questTab === 'daily' ? 'active' : ''}`} onClick={() => setQuestTab('daily')}>
                  每日任務 (8)
                </button>
                <button className={`tab-btn ${questTab === 'weekly' ? 'active' : ''}`} onClick={() => setQuestTab('weekly')}>
                  每週任務 (8)
                </button>
              </div>

              {questTab === 'daily' && (() => {
                const dailyQuests = QUESTS.filter((q) => q.scope === 'daily');
                const completedCount = dailyQuests.filter((q) => save.claimedQuestIds.includes(q.id)).length;
                return (
                  <div
                    style={{
                      background: 'rgba(56,189,248,0.12)',
                      border: '1px solid rgba(56,189,248,0.3)',
                      borderRadius: 12,
                      padding: 10,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 13 }}>
                      <strong>每日 8/8 完勝寶箱（{completedCount}/8）</strong>：💎 60 ＋ 🪙 800
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        className="btn-secondary"
                        disabled={completedCount < 8 || save.dailyBonusClaimed}
                        style={{ padding: '6px 12px', fontSize: 12 }}
                        onClick={() => onClaimDailyAllBonus(false)}
                      >
                        {save.dailyBonusClaimed ? '已領取' : '領取寶箱'}
                      </button>
                      <button
                        className="btn-primary"
                        disabled={completedCount < 8 || save.dailyBonusDoubled}
                        style={{ padding: '6px 12px', fontSize: 12 }}
                        onClick={() => onClaimDailyAllBonus(true)}
                      >
                        {save.dailyBonusDoubled ? '雙倍已領' : '⚡ 額外再拿一份'}
                      </button>
                    </div>
                  </div>
                );
              })()}

              <div className="grid-cards">
                {QUESTS.filter((q) => q.scope === questTab).map((q) => {
                  const prog = Math.min(q.target, save.questProgress[q.id] ?? 0);
                  const claimed = save.claimedQuestIds.includes(q.id);
                  const ready = prog >= q.target && !claimed;
                  return (
                    <div key={q.id} className="item-card">
                      <strong>{q.title}</strong>
                      <div style={{ fontSize: 12, color: '#94a3b8' }}>
                        進度：{prog} / {q.target}
                      </div>
                      <div className="stat-bar-track">
                        <div className="stat-bar-fill" style={{ width: `${(prog / q.target) * 100}%` }} />
                      </div>
                      <div style={{ fontSize: 12, color: '#fde68a' }}>
                        獎勵：🪙 {q.rewardCoins} · 💎 {q.rewardDiamonds * 2} (2×)
                      </div>
                      <button
                        className={ready ? 'btn-primary' : 'btn-secondary'}
                        disabled={!ready}
                        style={{ padding: '6px 10px', fontSize: 12, justifyContent: 'center' }}
                        onClick={() => onClaimQuest(q.id)}
                      >
                        {claimed ? '已領取 ✓' : ready ? '領取獎勵' : '進行中'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* === SHOP & GACHA === */}
        {activeModal === 'shop' && (
          <>
            <div className="modal-header">
              <h3>
                <ShoppingBag size={20} color="#ff9900" /> 商城與衝刺抽獎（100% 遊戲內貨幣，無課金）
              </h3>
              <button className="icon-btn" onClick={onClose}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div
                style={{
                  background: 'linear-gradient(135deg, rgba(255,61,104,0.18), rgba(56,189,248,0.16))',
                  border: '1px solid rgba(255,255,255,0.18)',
                  borderRadius: 16,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h4 style={{ margin: 0, fontSize: 17 }}>🎰 衝刺抽獎（5 部限定傳說車碎片 & 傳說尾焰）</h4>
                    <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                      機率：普通 50% · 稀有 36% · 史詩 12% · 傳說 2%｜保底進度：{save.gachaPityCounter} / 30 抽必出大量碎片
                    </div>
                  </div>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>💎 {save.diamonds}</div>
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    className="btn-secondary"
                    disabled={save.freeGachaUsed && save.diamonds < 100}
                    onClick={() => setGachaResults(onPullGacha(1))}
                  >
                    <Sparkles size={15} /> {save.freeGachaUsed ? '單抽（💎 100）' : '新手免費單抽！'}
                  </button>
                  <button
                    className="btn-primary"
                    disabled={save.diamonds < 950}
                    onClick={() => setGachaResults(onPullGacha(10))}
                  >
                    <Gift size={16} /> 十連抽（💎 950）
                  </button>
                </div>

                {gachaResults.length > 0 && (
                  <div style={{ background: 'rgba(0,0,0,0.35)', borderRadius: 12, padding: 10, fontSize: 12 }}>
                    <strong>抽獎結果：</strong>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                      {gachaResults.map((r, i) => (
                        <span key={i} className="pill-tag" style={{ background: 'rgba(255,255,255,0.12)' }}>
                          {r}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Gold Pack Exchange */}
              <div className="item-card" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
                <div>
                  <strong>🎁 金色套件包（目前點數：{save.goldPackTokens} / 100）</strong>
                  <div style={{ fontSize: 12, color: '#94a3b8' }}>每場完賽累積點數，集滿 100 點免費兌換 3 個 Lv.4~Lv.5 高級改裝套件！</div>
                </div>
                <button
                  className="btn-primary"
                  disabled={save.goldPackTokens < 100}
                  style={{ padding: '8px 16px', fontSize: 13 }}
                  onClick={() => setGachaResults([onClaimGoldPack()])}
                >
                  兌換金色套件包
                </button>
              </div>
            </div>
          </>
        )}

        {/* === AROUND-TAIWAN BOARD TOUR === */}
        {activeModal === 'tour' && (
          <>
            <div className="modal-header">
              <h3>
                <Compass size={20} color="#34d399" /> 台灣環島公路大富翁（已繞 {save.tourLaps} 圈）
              </h3>
              <button className="icon-btn" onClick={onClose}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 1fr) 1.2fr', gap: 16 }}>
              {/* Stylized Taiwan 40-landmark SVG Map */}
              <div
                style={{
                  background: 'radial-gradient(circle, rgba(14,116,144,0.35), rgba(15,23,42,0.9))',
                  borderRadius: 16,
                  border: '1px solid rgba(255,255,255,0.12)',
                  padding: 10,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <svg viewBox="0 0 100 102" width="100%" style={{ maxHeight: 340 }}>
                  <polygon
                    points={TOUR_LANDMARKS.map((l) => `${l.x},${l.y}`).join(' ')}
                    fill="rgba(22,163,74,0.22)"
                    stroke="#34d399"
                    strokeWidth="1.2"
                  />
                  {TOUR_LANDMARKS.map((lm) => {
                    const isHere = lm.index === save.tourPosition;
                    return (
                      <g key={lm.index}>
                        <circle
                          cx={lm.x}
                          cy={lm.y}
                          r={isHere ? 3.2 : 1.35}
                          fill={isHere ? '#ff3d68' : lm.rewardType === 'diamonds' ? '#38bdf8' : '#fbbf24'}
                          stroke={isHere ? '#fff' : 'none'}
                          strokeWidth="0.9"
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="item-card">
                  <div style={{ fontSize: 12, color: '#94a3b8' }}>目前所在位置（{save.tourPosition + 1} / 40）</div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: '#34d399' }}>
                    📍 {TOUR_LANDMARKS[save.tourPosition]?.name}
                  </div>
                  <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                    區域：{TOUR_LANDMARKS[save.tourPosition]?.region}
                  </div>
                </div>

                <div style={{ background: 'rgba(255,255,255,0.05)', padding: 12, borderRadius: 12, fontSize: 13 }}>
                  {tourLog}
                </div>

                <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.7 }}>
                  <div>🏁 繞滿 1 圈：贈送 💎 100 ＋ 限定塗裝「公路路標」</div>
                  <div>🏁 繞滿 3 圈：贈送 💎 100 ＋ 限定塗裝「環島貼紙」</div>
                  <div>🏁 繞滿 5 圈：贈送 💎 100 ＋ 傳說塗裝「立體台灣」</div>
                </div>

                <button
                  className="btn-primary"
                  disabled={save.tourDice <= 0}
                  style={{ justifyContent: 'center', marginTop: 'auto' }}
                  onClick={() => {
                    const res = onRollTourDice();
                    setTourLog(
                      `🎲 擲出 ${res.steps} 點！抵達「${res.landmarkName}」，獲得 ${res.rewardText}${
                        res.completedLap ? ' 🎉 完成環島一圈額外 +100 💎！' : ''
                      }`
                    );
                  }}
                >
                  <Dice5 size={18} /> 擲骰環島前進（剩餘骰子：{save.tourDice}）
                </button>
              </div>
            </div>
          </>
        )}

        {/* === ACHIEVEMENTS === */}
        {activeModal === 'achievements' && (
          <>
            <div className="modal-header">
              <h3>
                <Trophy size={20} color="#fbbf24" /> 車手成就（{save.unlockedAchievements.length}/{ACHIEVEMENTS.length}）
              </h3>
              <button className="icon-btn" onClick={onClose}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <div className="grid-cards">
                {ACHIEVEMENTS.map((ach) => {
                  const done = save.unlockedAchievements.includes(ach.id);
                  return (
                    <div key={ach.id} className={`item-card ${done ? 'selected' : ''}`}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <strong>{ach.name}</strong>
                        <span className="pill-tag" style={{ background: done ? 'rgba(74,222,128,0.2)' : 'rgba(255,255,255,0.08)', color: done ? '#4ade80' : '#94a3b8' }}>
                          {done ? '已達成 ✓' : `💎 ${ach.rewardDiamonds}`}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: '#94a3b8' }}>{ach.desc}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* === HOW TO PLAY === */}
        {activeModal === 'help' && (
          <>
            <div className="modal-header">
              <h3>
                <HelpCircle size={20} color="#38bdf8" /> 怎麼玩 & 甩尾技巧指南
              </h3>
              <button className="icon-btn" onClick={onClose}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13, lineHeight: 1.7 }}>
              <div><strong>1. 極簡雙鍵操作：</strong>車輛自動加速。電腦用 <code>← / →</code>（或 <code>A / D</code>），手機直接按住螢幕左／右半邊即可左右甩尾。</div>
              <div><strong>2. 提早鬆手拿「完美出彎」：</strong>按住愈久甩尾角度愈大；出彎前提前鬆手回正車頭，會觸發 <strong>Good Exit (+6 km/h)</strong> 或 <strong>Perfect Exit (+12 km/h)</strong> 瞬時加速！</div>
              <div><strong>3. 反打救車：</strong>甩尾角度過大出現 <code>⚠️ 反打</code> 警示時，立刻輕點反方向即可穩住車身。</div>
              <div><strong>4. 雙格氮氣：</strong>高速甩尾可快速為氮氣條充能（最多 2 格），按 <code>Space</code> 或點擊氮氣按鈕點燃尾焰衝刺！</div>
              <div><strong>5. 撞牆規則：</strong>輕度「貼牆」幾乎不掉速；正面撞牆會大幅掉速（升級「底盤」套件可有效減輕掉速）。卡住時可按 <code>R</code> 鍵復位。</div>
              <div><strong>6. 日後擴充自訂地圖 & 素材：</strong>點選「選擇賽道 → 匯入自訂地圖 JSON」即可隨時新增香港山道等自訂賽道；亦可將 <code>.glb</code> 車模放入專案 <code>public/models/cars/</code> 自動替換預設模型。</div>
            </div>
          </>
        )}

        {/* === SETTINGS, MUSIC & RECOVERY CODE === */}
        {activeModal === 'settings' && (
          <>
            <div className="modal-header">
              <h3>
                <Settings size={20} color="#cbd5e1" /> 設定・音樂・存檔移轉碼
              </h3>
              <button className="icon-btn" onClick={onClose}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Profile / Free AE86 */}
              <div className="item-card">
                <strong>🪪 車手暱稱與贈送「山神 86」</strong>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="input-field"
                    value={nickDraft}
                    maxLength={16}
                    onChange={(e) => setNickDraft(e.target.value)}
                    placeholder="輸入車手暱稱"
                  />
                  <button
                    className="btn-primary"
                    style={{ padding: '8px 14px', fontSize: 13, whiteSpace: 'nowrap' }}
                    onClick={() => onBindProfile(nickDraft.trim() || '山道車手')}
                  >
                    {save.accountBound ? '更新暱稱' : '綁定並領山神 86！'}
                  </button>
                </div>
              </div>

              {/* Quality & Audio */}
              <div className="item-card">
                <strong>⚙️ 畫質與音效</strong>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12 }}>3D 畫質：</span>
                  {(['ultra', 'eco'] as QualityMode[]).map((q) => (
                    <button
                      key={q}
                      className={`tab-btn ${save.settings.quality === q ? 'active' : ''}`}
                      onClick={() => onUpdateSettings({ quality: q })}
                    >
                      {q === 'ultra' ? '極致畫質' : '省電模式'}
                    </button>
                  ))}
                </div>
                <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 12 }}>
                  音效 {save.settings.sfxVolume}%
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={save.settings.sfxVolume}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      onUpdateSettings({ sfxVolume: v });
                      audioSynth.setVolumes(v, save.settings.bgmVolume);
                    }}
                    style={{ flex: 1 }}
                  />
                </label>
                <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 12 }}>
                  音樂 {save.settings.bgmVolume}%
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={save.settings.bgmVolume}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      onUpdateSettings({ bgmVolume: v });
                      audioSynth.setVolumes(save.settings.sfxVolume, v);
                    }}
                    style={{ flex: 1 }}
                  />
                </label>
              </div>

              {/* 8 Eurobeat Tracks + Custom MP3 */}
              <div className="item-card">
                <strong>
                  <Music size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  BGM 配樂（8 首原創 Eurobeat 合成曲 / 匯入我的音樂）
                </strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {BGM_TRACKS.map((t) => (
                    <button
                      key={t.index}
                      className={`tab-btn ${save.settings.bgmTrackIndex === t.index && !customMusicName ? 'active' : ''}`}
                      onClick={() => {
                        audioSynth.clearCustomMusic();
                        setCustomMusicName(null);
                        onUpdateSettings({ bgmTrackIndex: t.index });
                        audioSynth.setTrackIndex(t.index);
                      }}
                    >
                      {t.index + 1}. {t.title}
                    </button>
                  ))}
                </div>
                <label className="btn-secondary" style={{ width: 'fit-content', padding: '7px 12px', fontSize: 12, cursor: 'pointer' }}>
                  🎧 選擇本機 MP3 / OGG 作為「我的音樂」
                  <input
                    type="file"
                    accept="audio/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const name = audioSynth.loadCustomMusicFile(file);
                        setCustomMusicName(name);
                      }
                    }}
                  />
                </label>
                {customMusicName && <div style={{ fontSize: 12, color: '#4ade80' }}>正在使用自訂音樂：{customMusicName}</div>}
              </div>

              {/* Recovery Code Export / Import */}
              <div className="item-card">
                <strong>🔑 跨瀏覽器找回碼（編號：{save.recoveryCode}）</strong>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    className="btn-secondary"
                    style={{ padding: '7px 12px', fontSize: 12 }}
                    onClick={() => {
                      const code = exportSaveCode(save);
                      navigator.clipboard?.writeText(code).catch(() => {});
                      setImportDraft(code);
                      setImportMsg('已產生並複製完整存檔移轉碼！');
                    }}
                  >
                    匯出存檔碼
                  </button>
                  <button
                    className="btn-secondary"
                    style={{ padding: '7px 12px', fontSize: 12, color: '#fb7185' }}
                    onClick={() => {
                      if (window.confirm('確定要清除所有存檔重新開始嗎？')) onResetSave();
                    }}
                  >
                    重設存檔
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="input-field"
                    value={importDraft}
                    onChange={(e) => setImportDraft(e.target.value)}
                    placeholder="貼上 TDRIFT1:... 存檔碼還原進度"
                  />
                  <button
                    className="btn-primary"
                    style={{ padding: '7px 14px', fontSize: 12, whiteSpace: 'nowrap' }}
                    onClick={() => {
                      try {
                        const restored = importSaveCode(importDraft);
                        onImportSave(restored);
                        setImportMsg('存檔還原成功！');
                      } catch (err) {
                        setImportMsg(err instanceof Error ? err.message : '還原失敗');
                      }
                    }}
                  >
                    還原進度
                  </button>
                </div>
                {importMsg && <div style={{ fontSize: 12, color: '#38bdf8' }}>{importMsg}</div>}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
