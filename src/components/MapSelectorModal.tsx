import React, { useState } from 'react';
import { Eye, Map as MapIcon, Play, PlusCircle, Upload, X } from 'lucide-react';
import { BUILTIN_MAPS, DIFFICULTY_META, getTotalTrackCount, parseCustomMapJSON } from '../data/maps';
import { Difficulty, MapConfig, PlayerSave, TimeOfDay, TrackDirection } from '../types/game';
import { formatTime } from './RaceView';

interface MapSelectorModalProps {
  save: PlayerSave;
  selectedMapId: string;
  direction: TrackDirection;
  timeOfDay: TimeOfDay;
  aiLevel: number;
  onSelectMap: (mapId: string) => void;
  onChangeDirection: (dir: TrackDirection) => void;
  onChangeTimeOfDay: (tod: TimeOfDay) => void;
  onChangeAiLevel: (lv: number) => void;
  onAddCustomMap: (map: MapConfig) => void;
  onStartRace: (mode: 'solo' | 'demo') => void;
  onClose: () => void;
}

const SAMPLE_HK_MAP = JSON.stringify(
  {
    id: 'hk-tai-mo-shan',
    name: '香港・大帽山山道',
    subtitle: '自訂地圖範例：霧中髮夾彎高速下坡',
    difficulty: 'expert',
    biome: 'cloud-tea',
    bidirectional: true,
    defaultTime: 'night',
    roadWidth: 14.5,
    targetTimeSec: 75,
    customPoints: [
      { x: 0, y: 120, z: 0 },
      { x: 0, y: 118, z: 90 },
      { x: 65, y: 110, z: 180 },
      { x: 145, y: 100, z: 235 },
      { x: 90, y: 90, z: 320 },
      { x: -30, y: 78, z: 390 },
      { x: -115, y: 66, z: 465 },
      { x: -55, y: 55, z: 560 },
      { x: 65, y: 42, z: 640 },
      { x: 140, y: 30, z: 730 },
      { x: 50, y: 18, z: 830 },
      { x: 0, y: 10, z: 950 },
    ],
  },
  null,
  2
);

export const MapSelectorModal: React.FC<MapSelectorModalProps> = ({
  save,
  selectedMapId,
  direction,
  timeOfDay,
  aiLevel,
  onSelectMap,
  onChangeDirection,
  onChangeTimeOfDay,
  onChangeAiLevel,
  onAddCustomMap,
  onStartRace,
  onClose,
}) => {
  const [filter, setFilter] = useState<'all' | Difficulty | 'custom'>('all');
  const [showImport, setShowImport] = useState(false);
  const [jsonInput, setJsonInput] = useState(SAMPLE_HK_MAP);
  const [importError, setImportError] = useState<string | null>(null);

  const allMaps = [...BUILTIN_MAPS, ...save.customMaps];
  const totalTracks = getTotalTrackCount(allMaps);

  const filteredMaps = allMaps.filter((m) => {
    if (filter === 'all') return true;
    if (filter === 'custom') return m.layoutType === 'custom-points';
    return m.difficulty === filter;
  });

  const activeMap = allMaps.find((m) => m.id === selectedMapId) ?? allMaps[0];

  const handleImport = () => {
    try {
      const parsed = parseCustomMapJSON(jsonInput);
      onAddCustomMap(parsed);
      onSelectMap(parsed.id);
      setImportError(null);
      setShowImport(false);
      setFilter('custom');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'JSON 解析失敗');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            <MapIcon size={20} color="#ff3d68" />
            選擇賽道（{allMaps.length} 張地圖 / {totalTracks} 條正反賽道）
          </h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="icon-btn" onClick={() => setShowImport(!showImport)}>
              <PlusCircle size={15} /> {showImport ? '返回地圖列表' : '匯入自訂地圖 JSON'}
            </button>
            <button className="icon-btn" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          {showImport ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p style={{ margin: 0, fontSize: 13, color: '#cbd5e1' }}>
                之後想加香港山道（例如大帽山、飛鵝山、石澳道）或任何新賽道，只需貼上包含 3D 座標點{' '}
                <code>customPoints</code> 的 JSON 即可即時生成 3D 賽道並永久存檔！
              </p>
              <textarea
                className="input-field"
                rows={13}
                value={jsonInput}
                onChange={(e) => setJsonInput(e.target.value)}
                style={{ fontFamily: 'monospace', fontSize: 12 }}
              />
              {importError && <div style={{ color: '#fb7185', fontSize: 13 }}>{importError}</div>}
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn-primary" onClick={handleImport}>
                  <Upload size={16} /> 匯入並試跑此地圖
                </button>
                <button className="btn-secondary" onClick={() => setJsonInput(SAMPLE_HK_MAP)}>
                  重設為大帽山範例
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Difficulty filter tabs */}
              <div className="tab-strip">
                <button className={`tab-btn ${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')}>
                  全部 ({allMaps.length})
                </button>
                {(['easy', 'normal', 'hard', 'expert'] as Difficulty[]).map((d) => {
                  const count = allMaps.filter((m) => m.difficulty === d).length;
                  return (
                    <button
                      key={d}
                      className={`tab-btn ${filter === d ? 'active' : ''}`}
                      onClick={() => setFilter(d)}
                    >
                      {DIFFICULTY_META[d].label} ({count})
                    </button>
                  );
                })}
                <button
                  className={`tab-btn ${filter === 'custom' ? 'active' : ''}`}
                  onClick={() => setFilter('custom')}
                >
                  自訂地圖 ({save.customMaps.length})
                </button>
              </div>

              {/* Track Options Bar */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 12,
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: 'rgba(255,255,255,0.04)',
                  borderRadius: 12,
                  padding: '10px 14px',
                  marginBottom: 14,
                }}
              >
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, color: '#94a3b8' }}>方向：</span>
                  <button
                    className={`tab-btn ${direction === 'forward' ? 'active' : ''}`}
                    onClick={() => onChangeDirection('forward')}
                  >
                    正向
                  </button>
                  <button
                    className={`tab-btn ${direction === 'reverse' ? 'active' : ''}`}
                    disabled={!activeMap.bidirectional}
                    onClick={() => onChangeDirection('reverse')}
                  >
                    {activeMap.bidirectional ? '反向' : '單向下坡'}
                  </button>

                  <span style={{ fontSize: 12, color: '#94a3b8', marginLeft: 8 }}>時段：</span>
                  {(
                    [
                      ['default', '預設'],
                      ['morning', '早上'],
                      ['evening', '傍晚'],
                      ['night', '晚上'],
                    ] as Array<[TimeOfDay, string]>
                  ).map(([tod, label]) => (
                    <button
                      key={tod}
                      className={`tab-btn ${timeOfDay === tod ? 'active' : ''}`}
                      onClick={() => onChangeTimeOfDay(tod)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 12, color: '#94a3b8' }}>AI 對手：</span>
                  <select
                    className="input-field"
                    style={{ width: 'auto', padding: '5px 10px' }}
                    value={aiLevel}
                    onChange={(e) => onChangeAiLevel(Number(e.target.value))}
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((lv) => (
                      <option key={lv} value={lv} style={{ background: '#16131f' }}>
                        Lv.{lv} {lv >= 7 ? '(車神)' : lv >= 4 ? '(老手)' : '(新手)'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 39-Map Grid */}
              <div className="grid-cards">
                {filteredMaps.map((m) => {
                  const meta = DIFFICULTY_META[m.difficulty];
                  const best = save.bestTimes[`${m.id}_${m.bidirectional ? direction : 'forward'}`];
                  const isSel = m.id === activeMap.id;
                  return (
                    <div
                      key={m.id}
                      className={`item-card ${isSel ? 'selected' : ''}`}
                      onClick={() => {
                        onSelectMap(m.id);
                        if (!m.bidirectional) onChangeDirection('forward');
                      }}
                      style={{ cursor: 'pointer' }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: 15 }}>{m.name}</strong>
                        <span className="pill-tag" style={{ background: meta.badgeBg, color: meta.color }}>
                          {meta.label}
                        </span>
                      </div>
                      <div style={{ fontSize: 11, color: '#94a3b8', lineHeight: 1.4 }}>{m.subtitle}</div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginTop: 4 }}>
                        <span style={{ color: '#fbbf24' }}>WR {formatTime(m.wrTimeSec)}</span>
                        <span style={{ color: best ? '#4ade80' : '#64748b' }}>
                          {best ? `最佳 ${formatTime(best)}` : `目標 ${formatTime(m.targetTimeSec)}`}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 2 }}>
                        {!m.bidirectional && (
                          <span className="pill-tag" style={{ background: 'rgba(244,63,94,0.2)', color: '#fda4af' }}>
                            單向下坡
                          </span>
                        )}
                        {m.goldDropHint && (
                          <span className="pill-tag" style={{ background: 'rgba(251,191,36,0.18)', color: '#fde047' }}>
                            {m.goldDropHint}
                          </span>
                        )}
                        {m.hazards.length > 0 && (
                          <span className="pill-tag" style={{ background: 'rgba(56,189,248,0.18)', color: '#7dd3fc' }}>
                            捷徑/機關 {m.hazards.length}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {!showImport && (
          <div
            style={{
              padding: '12px 18px',
              borderTop: '1px solid rgba(255,255,255,0.1)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
            }}
          >
            <div style={{ fontSize: 13 }}>
              已選：<strong>{activeMap.name}</strong>（{activeMap.bidirectional ? (direction === 'reverse' ? '反向' : '正向') : '單向下坡'} · AI Lv.{aiLevel}）
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn-secondary" onClick={() => onStartRace('demo')}>
                <Eye size={15} /> 看示範
              </button>
              <button className="btn-primary" onClick={() => onStartRace('solo')}>
                <Play size={16} /> 開始單人挑戰
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
