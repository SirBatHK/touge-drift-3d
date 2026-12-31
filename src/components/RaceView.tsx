import React, { useEffect, useRef, useState } from 'react';
import { Flame, Pause, Play, RotateCcw, Trophy, Volume2, Home } from 'lucide-react';
import { audioSynth } from '../engine/audioSynth';
import { RaceEngine } from '../engine/raceEngine';
import { PART_LEVEL_COLORS, PART_SLOTS } from '../data/customization';
import { QualityMode, RaceConfig, RaceHudState, RaceResult } from '../types/game';

interface RaceViewProps {
  config: RaceConfig;
  quality: QualityMode;
  sfxVolume: number;
  bgmVolume: number;
  plateText: string;
  onVolumeChange: (sfx: number, bgm: number) => void;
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

export const RaceView: React.FC<RaceViewProps> = ({
  config,
  quality,
  sfxVolume,
  bgmVolume,
  plateText,
  onVolumeChange,
  onRaceFinished,
  onExit,
  onRestart,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RaceEngine | null>(null);
  const [hud, setHud] = useState<RaceHudState | null>(null);
  const [paused, setPaused] = useState(false);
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
      px: 8 + ((x - minX + padX) / span) * 84,
      py: 8 + ((z - minZ + padZ) / span) * 84,
    };
  };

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
            ◀ 按住左甩 (← / A)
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
            按住右甩 (→ / D) ▶
          </div>
        </div>
      )}

      {/* Race HUD */}
      <div className="race-hud" style={{ zIndex: 10 }}>
        <div className="race-top">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="race-stats-box">
              <div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>
                  {config.map.name} · {config.direction === 'reverse' ? '反向' : '正向'}
                  {config.mode === 'demo' ? '（示範自動駕駛）' : ''}
                </div>
                <div style={{ fontSize: 20, fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>
                  {formatTime(hud?.elapsedSec ?? 0)}
                </div>
              </div>
              <div style={{ borderLeft: '1px solid rgba(255,255,255,0.14)', paddingLeft: 12 }}>
                <div style={{ fontSize: 11, color: '#fbbf24' }}>🎯 目標 {formatTime(targetTime)}</div>
                <div style={{ fontSize: 14, fontWeight: 800 }}>
                  名次 {hud?.rank ?? 1}/{hud?.totalRacers ?? 1} · {Math.round((hud?.progress ?? 0) * 100)}%
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6 }}>
              <button className="icon-btn" onClick={togglePause}>
                <Pause size={14} /> 暫停
              </button>
              {config.mode !== 'demo' && (
                <button
                  className="icon-btn"
                  disabled={(hud?.resetCooldown ?? 0) > 0}
                  onClick={() => engineRef.current?.resetCar()}
                >
                  <RotateCcw size={14} />{' '}
                  {(hud?.resetCooldown ?? 0) > 0 ? `復位 ${hud!.resetCooldown.toFixed(1)}s` : '復位 (R)'}
                </button>
              )}
              {config.mode === 'demo' && (
                <button className="icon-btn" onClick={onExit}>
                  <Home size={14} /> 結束示範
                </button>
              )}
            </div>
          </div>

          {/* Rally Pace Note */}
          {hud?.paceNote && hud.countdown <= 0 && !hud.finished && (
            <div className={`pace-note-box sev-${hud.paceNote.severity}`}>
              <div style={{ fontSize: 16, fontWeight: 900 }}>
                {hud.paceNote.direction === 'left' && '↖ '}
                {hud.paceNote.direction === 'right' && '↗ '}
                {hud.paceNote.direction === 'hairpin-left' && '↩ '}
                {hud.paceNote.direction === 'hairpin-right' && '↪ '}
                {hud.paceNote.direction === 'hazard' && '⚠️ '}
                {hud.paceNote.label}
              </div>
              <div style={{ fontSize: 12, color: '#fde68a', fontWeight: 700 }}>
                {hud.paceNote.distanceM < 18 ? '入彎！' : `${hud.paceNote.distanceM} m`}
              </div>
            </div>
          )}

          {/* Curved Minimap */}
          {minimap && (
            <div className="minimap-box">
              <svg viewBox="0 0 100 100" width="100%" height="100%">
                <polyline
                  fill="none"
                  stroke="rgba(255,255,255,0.45)"
                  strokeWidth="3.5"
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
                  return <circle cx={r.px} cy={r.py} r="4.2" fill="#38bdf8" stroke="#fff" strokeWidth="1" />;
                })()}
                {hud && (() => {
                  const p = projectMinimap(hud.playerMinimapPos.x, hud.playerMinimapPos.z);
                  return <circle cx={p.px} cy={p.py} r="5" fill="#ff3d68" stroke="#fff" strokeWidth="1.5" />;
                })()}
              </svg>
            </div>
          )}
        </div>

        {/* Center Alerts */}
        <div className="race-center-banners">
          {hud && hud.countdown > 0 && <div className="countdown-num">{hud.countdown}</div>}
          {hud?.countersteerWarning && <div className="countersteer-banner">⚠️ 反打救車！輕點反方向</div>}
          {hud?.exitBoostBanner && (
            <div className="exit-banner">
              ⚡ {hud.exitBoostBanner.label} +{hud.exitBoostBanner.bonus} km/h
            </div>
          )}
          {hud?.wallImpactText && (
            <div
              style={{
                background: 'rgba(15, 23, 42, 0.85)',
                padding: '5px 14px',
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 800,
              }}
            >
              {hud.wallImpactText}
            </div>
          )}
        </div>

        {/* Bottom Nitro + Speedo */}
        <div className="race-bottom">
          <div style={{ fontSize: 12, color: '#cbd5e1', background: 'rgba(14,12,20,0.65)', padding: '5px 10px', borderRadius: 8 }}>
            {hud?.isDrifting ? `🔥 甩尾中 ${Math.abs(hud.driftAngleDeg)}°` : '按住左右甩尾 · 鬆手回正拿加速'}
          </div>

          <div className="nitro-panel">
            <div className="nitro-bars">
              <div className="nitro-bar">
                <div className="nitro-bar-fill" style={{ width: `${Math.min(1, hud?.nitro ?? 0) * 100}%` }} />
              </div>
              <div className="nitro-bar">
                <div className="nitro-bar-fill" style={{ width: `${Math.max(0, (hud?.nitro ?? 0) - 1) * 100}%` }} />
              </div>
            </div>
            {config.mode !== 'demo' && (
              <button
                className={`nitro-btn ${(hud?.nitro ?? 0) >= 1 ? 'ready' : ''}`}
                disabled={(hud?.nitro ?? 0) < 1}
                onClick={() => engineRef.current?.triggerNitro()}
              >
                <Flame size={15} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                氮氣推進 (Space)
              </button>
            )}
          </div>

          <div className="speedo-card">
            <div style={{ fontSize: 11, color: '#38bdf8', fontWeight: 800 }}>
              GEAR {hud?.gear ?? 1} · {hud?.fps ?? 60} FPS
            </div>
            <div className="speedo-val">{hud?.speedKmh ?? 0}</div>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>km/h</div>
          </div>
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
