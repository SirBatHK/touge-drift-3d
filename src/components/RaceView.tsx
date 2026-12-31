import React, { useEffect, useRef, useState } from 'react';
import { Camera, Car, Disc, Flame, Home, Pause, Play, RotateCcw, Trophy, Volume2 } from 'lucide-react';
import { CLASSIC_CARS } from '../data/cars';
import { PART_LEVEL_COLORS, PART_SLOTS } from '../data/customization';
import { audioSynth } from '../engine/audioSynth';
import { RaceEngine } from '../engine/raceEngine';
import { QualityMode, RaceConfig, RaceHudState, RaceResult } from '../types/game';

interface RaceViewProps {
  config: RaceConfig;
  quality: QualityMode;
  sfxVolume: number;
  bgmVolume: number;
  plateText: string;
  onVolumeChange: (sfx: number, bgm: number) => void;
  onSwitchCar?: (carId: string) => void;
  onRaceFinished: (raw: {
    timeSec: number;
    wonAi: boolean;
    driftCount: number;
    perfectExitCount: number;
    nitroCount: number;
  }) => RaceResult;
  onExit: () => void;
  onRestart: () => void;
}

export function formatTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  const whole = Math.floor(rem);
  const ms = Math.floor((rem - whole) * 1000);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

/** Circular segmented cyan-to-orange tachometer with RPM & dynamic Weight Transfer gauge */
const SegmentedTachometer: React.FC<{
  speedKmh: number;
  gear: number;
  rpm: number;
  rpmRatio: number;
  weightFrontRatio: number;
}> = ({ speedKmh, gear, rpm, rpmRatio, weightFrontRatio }) => {
  const segments = 32;
  const activeCount = Math.round(Math.min(1, Math.max(0.05, rpmRatio)) * segments);
  const startDeg = 135;
  const sweepDeg = 270;
  const frontPct = Math.round(Math.min(72, Math.max(28, weightFrontRatio * 100)));
  const rearPct = 100 - frontPct;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
      <div className="tach-wrap">
        <svg viewBox="0 0 120 120" width="114" height="114">
          {Array.from({ length: segments }).map((_, i) => {
            const frac = i / (segments - 1);
            const deg = startDeg + frac * sweepDeg;
            const rad = (deg * Math.PI) / 180;
            const r1 = 44;
            const r2 = 54;
            const x1 = 60 + Math.cos(rad) * r1;
            const y1 = 60 + Math.sin(rad) * r1;
            const x2 = 60 + Math.cos(rad) * r2;
            const y2 = 60 + Math.sin(rad) * r2;
            const isLit = i < activeCount;
            const color =
              frac > 0.82 ? '#fb7185' : frac > 0.68 ? '#fb923c' : frac > 0.5 ? '#fde047' : '#2dd4bf';
            return (
              <line
                key={i}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={isLit ? color : 'rgba(255,255,255,0.22)'}
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            );
          })}
        </svg>
        <div className="tach-center">
          <div className="tach-speed">{speedKmh}</div>
          <div className="tach-unit">km/h</div>
          <div className="tach-gear">G{gear}</div>
          <div className="tach-rpm">{rpm} RPM</div>
        </div>
      </div>

      {/* Live Weight Transfer Bar (Front Dive vs Rear Squat) */}
      <div className="weight-transfer-card" title="即時重心轉移（煞車前傾／加速後沉）">
        <div className="weight-transfer-labels">
          <span>前 {frontPct}%</span>
          <span>後 {rearPct}%</span>
        </div>
        <div className="weight-transfer-track">
          <div
            className="weight-transfer-front"
            style={{ width: `${frontPct}%` }}
          />
          <div className="weight-transfer-mid" />
        </div>
      </div>
    </div>
  );
};

export const RaceView: React.FC<RaceViewProps> = ({
  config,
  quality,
  sfxVolume,
  bgmVolume,
  plateText,
  onVolumeChange,
  onSwitchCar,
  onRaceFinished,
  onExit,
  onRestart,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RaceEngine | null>(null);
  const [hud, setHud] = useState<RaceHudState | null>(null);
  const [paused, setPaused] = useState(false);
  const [carMenuOpen, setCarMenuOpen] = useState(false);
  const [result, setResult] = useState<RaceResult | null>(null);
  const [minimap, setMinimap] = useState<ReturnType<RaceEngine['getTrackMinimapData']> | null>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    audioSynth.setVolumes(sfxVolume, bgmVolume);

    const engine = new RaceEngine(hostRef.current, config, quality, plateText, {
      onHudUpdate: (nextHud) => setHud(nextHud),
      onFinish: (raw) => {
        const res = onRaceFinished(raw);
        setResult(res);
      },
    });
    engineRef.current = engine;
    setMinimap(engine.getTrackMinimapData());

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  const togglePause = () => {
    const next = !paused;
    setPaused(next);
    engineRef.current?.setPaused(next);
  };

  const targetTime = config.licenseExam ? config.licenseExam.targetTimeSec : config.map.targetTimeSec;

  const projectMinimap = (x: number, z: number) => {
    if (!minimap) return { px: 50, py: 50 };
    const { minX, maxX, minZ, maxZ } = minimap.bounds;
    const span = Math.max(maxX - minX, maxZ - minZ, 1);
    const padX = (span - (maxX - minX)) * 0.5;
    const padZ = (span - (maxZ - minZ)) * 0.5;
    return {
      px: 10 + ((x - minX + padX) / span) * 80,
      py: 10 + ((z - minZ + padZ) / span) * 80,
    };
  };

  const nitroReady = (hud?.nitro ?? 0) >= 1;

  return (
    <div className="app-root">
      <div ref={hostRef} className="canvas-host" />

      {/* Mobile/Mouse Hold Left & Right Steering Zones */}
      {!paused && !result && config.mode !== 'demo' && (
        <div className="touch-zones">
          <div
            className="touch-zone left"
            onPointerDown={() => {
              audioSynth.unlock();
              engineRef.current?.setTouchSteer('left', true);
            }}
            onPointerUp={() => engineRef.current?.setTouchSteer('left', false)}
            onPointerLeave={() => engineRef.current?.setTouchSteer('left', false)}
            onPointerCancel={() => engineRef.current?.setTouchSteer('left', false)}
          >
            ◀ 按住左甩
          </div>
          <div
            className="touch-zone right"
            onPointerDown={() => {
              audioSynth.unlock();
              engineRef.current?.setTouchSteer('right', true);
            }}
            onPointerUp={() => engineRef.current?.setTouchSteer('right', false)}
            onPointerLeave={() => engineRef.current?.setTouchSteer('right', false)}
            onPointerCancel={() => engineRef.current?.setTouchSteer('right', false)}
          >
            按住右甩 ▶
          </div>
        </div>
      )}

      {/* Clean Unobstructed Arcade Race HUD */}
      <div className="race-hud" style={{ zIndex: 10 }}>
        <div className="race-top">
          {/* Top-Left: Rank, Timer, Target, Weather, Wheel Debug & Transparent Curved Minimap */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div className="hud-outlined">
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                <span style={{ fontSize: 32, fontWeight: 900, fontStyle: 'italic', lineHeight: 1 }}>
                  {hud?.rank ?? 1}
                </span>
                <span style={{ fontSize: 16, fontWeight: 800, opacity: 0.85 }}>/{hud?.totalRacers ?? 1}</span>
                {config.mode === 'demo' && (
                  <span style={{ fontSize: 12, marginLeft: 8, color: '#38bdf8' }}>示範自動駕駛</span>
                )}
              </div>
              <div style={{ fontSize: 20, fontWeight: 900, fontStyle: 'italic', fontVariantNumeric: 'tabular-nums' }}>
                {formatTime(hud?.elapsedSec ?? 0)}
              </div>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#fde047' }}>
                🎯 {formatTime(targetTime)} · {Math.round((hud?.progress ?? 0) * 100)}%
              </div>
              {hud?.weather === 'rain' && (
                <div className="weather-hud-pill">🌧️ 雨天濕滑 · 水窪反光</div>
              )}
              {hud?.wheelDebug && (
                <div className="wheel-debug-box">
                  <div style={{ color: '#38bdf8', fontWeight: 800 }}>
                    WHEEL DEBUG (G) · {hud.activeCarLabel}
                  </div>
                  {(['FL', 'FR', 'RL', 'RR'] as const).map((k) => (
                    <div key={k}>
                      {k}: ({hud.wheelDebug![k][0].toFixed(2)}, {hud.wheelDebug![k][1].toFixed(2)},{' '}
                      {hud.wheelDebug![k][2].toFixed(2)})
                    </div>
                  ))}
                </div>
              )}
            </div>

            {minimap && (
              <div className="minimap-transparent">
                <svg viewBox="0 0 100 100" width="98" height="98">
                  <polyline
                    fill="none"
                    stroke="rgba(255,255,255,0.88)"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={minimap.points
                      .map((p) => {
                        const { px, py } = projectMinimap(p.x, p.z);
                        return `${px.toFixed(1)},${py.toFixed(1)}`;
                      })
                      .join(' ')}
                  />
                  {config.mode === 'solo' && hud && (() => {
                    const r = projectMinimap(hud.rivalMinimapPos.x, hud.rivalMinimapPos.z);
                    return <circle cx={r.px} cy={r.py} r="4.5" fill="#38bdf8" stroke="#0f172a" strokeWidth="1.2" />;
                  })()}
                  {hud && (() => {
                    const p = projectMinimap(hud.playerMinimapPos.x, hud.playerMinimapPos.z);
                    return <circle cx={p.px} cy={p.py} r="5.2" fill="#ff3d68" stroke="#ffffff" strokeWidth="1.8" />;
                  })()}
                </svg>
              </div>
            )}
          </div>

          {/* Top-Center: Clean Floating Gold-Outlined Pace Notes */}
          <div style={{ textAlign: 'center', paddingTop: 4 }}>
            {hud?.paceNote && hud.countdown <= 0 && !hud.finished && (
              <div className={`pace-note-clean sev-${hud.paceNote.severity}`}>
                <span>
                  {hud.paceNote.direction === 'left' && '↖ '}
                  {hud.paceNote.direction === 'right' && '↗ '}
                  {hud.paceNote.direction === 'hairpin-left' && '↩ '}
                  {hud.paceNote.direction === 'hairpin-right' && '↪ '}
                  {hud.paceNote.direction === 'hazard' && '⚠️ '}
                  {hud.paceNote.label}
                </span>
                <span style={{ marginLeft: 10 }}>
                  {hud.paceNote.distanceM < 22 ? '入彎' : `${hud.paceNote.distanceM} m`}
                </span>
              </div>
            )}
            {hud?.isDrifting && hud.countdown <= 0 && !hud.finished && (
              <div className="drift-angle-tag">甩尾 {Math.abs(hud.driftAngleDeg)}°</div>
            )}
          </div>

          {/* Top-Right: Live Car Switcher, Camera, Reset, Pause & Circular Segmented Tachometer */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8, paddingTop: 6 }}>
              {config.mode !== 'license' && (
                <div className="car-switcher-wrap">
                  <button
                    className="hud-mini-btn"
                    onClick={() => setCarMenuOpen((v) => !v)}
                    title="即時切換 4 部經典名車"
                  >
                    <Car size={18} />
                    <span>換車</span>
                  </button>
                  {carMenuOpen && (
                    <div className="car-switcher-popover">
                      {CLASSIC_CARS.map((c) => {
                        const isActive = (hud?.activeCarId ?? config.carId) === c.id;
                        return (
                          <button
                            key={c.id}
                            className={`car-switcher-item ${isActive ? 'active' : ''}`}
                            onClick={() => {
                              engineRef.current?.switchCar(c.id);
                              onSwitchCar?.(c.id);
                              setCarMenuOpen(false);
                            }}
                          >
                            <span
                              style={{
                                width: 11,
                                height: 11,
                                borderRadius: '50%',
                                background: c.paintColor,
                                border: '1.5px solid rgba(255,255,255,0.75)',
                                flexShrink: 0,
                              }}
                            />
                            <span style={{ flex: 1 }}>{c.label}</span>
                            <span style={{ fontSize: 10, opacity: 0.75 }}>{c.targetLength}m</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
              <button
                className="hud-mini-btn"
                onClick={() => engineRef.current?.toggleCamera()}
                title="切換視角：追尾 / 車內 (C)"
              >
                <Camera size={18} />
                <span>{hud?.cameraMode === 'cockpit' ? '車內' : '追尾'}</span>
              </button>
              {config.mode !== 'demo' ? (
                <button
                  className="hud-mini-btn"
                  disabled={(hud?.resetCooldown ?? 0) > 0}
                  onClick={() => engineRef.current?.resetCar()}
                  title="復位 (R)"
                >
                  <RotateCcw size={18} />
                  <span>{(hud?.resetCooldown ?? 0) > 0 ? `${hud!.resetCooldown.toFixed(0)}s` : '復位'}</span>
                </button>
              ) : (
                <button className="hud-mini-btn" onClick={onExit}>
                  <Home size={18} />
                  <span>結束</span>
                </button>
              )}
              <button className="hud-mini-btn" onClick={togglePause} title="暫停">
                <Pause size={18} />
                <span>暫停</span>
              </button>
            </div>

            <SegmentedTachometer
              speedKmh={hud?.speedKmh ?? 0}
              gear={hud?.gear ?? 1}
              rpm={hud?.rpm ?? 1150}
              rpmRatio={hud?.rpmRatio ?? 0.1}
              weightFrontRatio={hud?.weightFrontRatio ?? 0.52}
            />
          </div>
        </div>

        {/* Center Alerts */}
        <div className="race-center-banners">
          {hud && hud.countdown > 0 && <div className="countdown-num">{hud.countdown}</div>}
          {hud?.understeerWarning && (
            <div className="understeer-banner">⚠️ 推頭 UNDERSTEER（減速入彎）</div>
          )}
          {hud?.countersteerWarning && <div className="countersteer-banner">⚠️ 反打！輕點反方向</div>}
          {hud?.slipstreamActive && (
            <div className="slipstream-banner">💨 尾流吸力 SLIPSTREAM +14 km/h</div>
          )}
          {hud?.exitBoostBanner && (
            <div className="exit-banner">
              ⚡ {hud.exitBoostBanner.label} +{hud.exitBoostBanner.bonus} km/h
            </div>
          )}
          {hud?.wallImpactText && <div className="impact-toast">{hud.wallImpactText}</div>}
        </div>

        {/* Bottom-Center: Brake Hold Button + Sleek Nitro Capsule */}
        <div className="bottom-controls-row">
          {config.mode !== 'demo' && (
            <button
              className={`brake-capsule ${hud?.isBraking ? 'active' : ''}`}
              onPointerDown={() => {
                audioSynth.unlock();
                engineRef.current?.setTouchBrake(true);
              }}
              onPointerUp={() => engineRef.current?.setTouchBrake(false)}
              onPointerLeave={() => engineRef.current?.setTouchBrake(false)}
              onPointerCancel={() => engineRef.current?.setTouchBrake(false)}
              style={{ pointerEvents: 'auto' }}
              title="按住煞車 (↓ / S)"
            >
              <div className="brake-capsule-icon">
                <Disc size={20} />
              </div>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontSize: 14, fontWeight: 900, lineHeight: 1.1 }}>煞車</div>
                <div style={{ fontSize: 10, color: '#fecdd3', fontWeight: 700 }}>↓ / S</div>
              </div>
            </button>
          )}

          <button
            className={`nitro-capsule ${nitroReady ? 'ready' : ''}`}
            disabled={config.mode === 'demo' || !nitroReady}
            onClick={() => engineRef.current?.triggerNitro()}
            style={{ pointerEvents: 'auto' }}
          >
            <div className="nitro-capsule-icon">
              <Flame size={22} />
            </div>
            <div className="nitro-capsule-body">
              <div style={{ fontSize: 15, fontWeight: 900, letterSpacing: '0.12em' }}>
                {hud?.isNitroActive ? '氮氣爆發中！' : '氮氣'}
              </div>
              <div className="nitro-capsule-bars">
                <div className="nitro-capsule-bar">
                  <div
                    className="nitro-capsule-fill"
                    style={{ width: `${Math.min(1, hud?.nitro ?? 0) * 100}%` }}
                  />
                </div>
                <div className="nitro-capsule-bar">
                  <div
                    className="nitro-capsule-fill"
                    style={{ width: `${Math.max(0, (hud?.nitro ?? 0) - 1) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Pause Modal */}
      {paused && !result && (
        <div className="modal-backdrop">
          <div className="modal-card" style={{ maxWidth: 420 }}>
            <div className="modal-header">
              <h3>暫停選單</h3>
              <span style={{ fontSize: 12, color: '#94a3b8' }}>
                畫質 {quality === 'ultra' ? '極致' : '省電'} · {hud?.fps ?? 60} FPS
              </span>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
                <Volume2 size={16} /> 音效 {sfxVolume}%
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sfxVolume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onVolumeChange(v, bgmVolume);
                    audioSynth.setVolumes(v, bgmVolume);
                  }}
                  style={{ flex: 1 }}
                />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
                <Volume2 size={16} /> 音樂 {bgmVolume}%
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={bgmVolume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onVolumeChange(sfxVolume, v);
                    audioSynth.setVolumes(sfxVolume, v);
                  }}
                  style={{ flex: 1 }}
                />
              </label>

              <button className="btn-primary" style={{ justifyContent: 'center' }} onClick={togglePause}>
                <Play size={16} /> 繼續比賽
              </button>
              <button className="btn-secondary" style={{ justifyContent: 'center' }} onClick={onRestart}>
                <RotateCcw size={16} /> 重新開始
              </button>
              <button className="btn-secondary" style={{ justifyContent: 'center' }} onClick={onExit}>
                <Home size={16} /> 返回大廳
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Finish Result Modal */}
      {result && (
        <div className="modal-backdrop">
          <div className="modal-card" style={{ maxWidth: 500 }}>
            <div className="modal-header">
              <h3>
                <Trophy size={20} color="#fbbf24" />
                {config.mode === 'demo'
                  ? '示範跑法結束'
                  : config.mode === 'license'
                  ? result.beatTarget
                    ? '駕照考試合格！'
                    : '未達目標時間'
                  : result.wonAi
                  ? '挑戰勝利！'
                  : '完賽結算'}
              </h3>
              {result.isNewRecord && (
                <span className="pill-tag" style={{ background: '#ff3d68', color: '#fff' }}>
                  NEW RECORD!
                </span>
              )}
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ color: '#94a3b8' }}>完賽時間</span>
                <span style={{ fontSize: 30, fontWeight: 900, color: result.beatTarget ? '#4ade80' : '#f8fafc' }}>
                  {formatTime(result.timeSec)}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#cbd5e1' }}>
                <span>目標時間：{formatTime(result.targetTimeSec)}</span>
                <span>
                  甩尾 {result.driftCount} 次 · 完美出彎 {result.perfectExitCount} 次
                </span>
              </div>

              {config.mode !== 'demo' && (
                <div
                  style={{
                    background: 'rgba(255,255,255,0.05)',
                    borderRadius: 12,
                    padding: 12,
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 8,
                    fontSize: 13,
                  }}
                >
                  <div>🪙 金幣 +{result.coinsEarned}</div>
                  <div>💎 鑽石 +{result.diamondsEarned}</div>
                  <div>⭐ 經驗值 +{result.xpEarned}</div>
                  <div>🎲 環島骰子 +{result.diceEarned}</div>
                  <div>🎁 金包點數 +{result.goldTokensEarned}</div>
                  {result.droppedPart && (
                    <div style={{ color: PART_LEVEL_COLORS[result.droppedPart.level].color, fontWeight: 800 }}>
                      🔧 掉落 {PART_SLOTS.find((p) => p.slot === result.droppedPart!.slot)?.name} Lv.
                      {result.droppedPart.level}
                    </div>
                  )}
                </div>
              )}

              {result.unlockedCarName && (
                <div style={{ background: 'rgba(255,61,104,0.2)', border: '1px solid #ff3d68', padding: 10, borderRadius: 10, fontWeight: 800 }}>
                  🎉 解鎖新車：{result.unlockedCarName}！快去車庫試駕！
                </div>
              )}
              {result.passedLicenseTitle && (
                <div style={{ background: 'rgba(251,191,36,0.2)', border: '1px solid #fbbf24', padding: 10, borderRadius: 10, fontWeight: 800 }}>
                  🏅 考取稱號：{result.passedLicenseTitle}！
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
                <button className="btn-primary" style={{ flex: 1, justifyContent: 'center' }} onClick={onRestart}>
                  <RotateCcw size={16} /> 再跑一場
                </button>
                <button className="btn-secondary" style={{ flex: 1, justifyContent: 'center' }} onClick={onExit}>
                  <Home size={16} /> 返回大廳
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
