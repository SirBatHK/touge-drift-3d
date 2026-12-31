import React, { useState } from 'react';
import { Eye, Globe, Map as MapIcon, Play, PlusCircle, RefreshCw, Upload, X } from 'lucide-react';
import { DIFFICULTY_META, getTotalTrackCount, parseCustomMapJSON } from '../data/maps';
import { BakedOsmTrackData } from '../engine/osmTrackLoader';
import { MapConfig, PlayerSave, TimeOfDay, TrackDirection, WeatherMode } from '../types/game';
import { formatTime } from './RaceView';

interface MapSelectorModalProps {
  save: PlayerSave;
  maps: MapConfig[];
  osmMeta: Record<string, BakedOsmTrackData | undefined>;
  selectedMapId: string;
  direction: TrackDirection;
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  aiLevel: number;
  onSelectMap: (mapId: string) => void;
  onChangeDirection: (dir: TrackDirection) => void;
  onChangeTimeOfDay: (tod: TimeOfDay) => void;
  onChangeWeather: (w: WeatherMode) => void;
  onChangeAiLevel: (lv: number) => void;
  onRefreshOsm: (id: 'haruna' | 'tuen-mun-road') => Promise<void>;
  onAddCustomMap: (map: MapConfig) => void;
  onStartRace: (mode: 'solo' | 'demo') => void;
  onClose: () => void;
}

const SAMPLE_HK_MAP = JSON.stringify(
  {
    id: 'hk-tai-mo-shan',
    name: '香港・大帽山山道',
    subtitle: '自訂地圖範例：荃錦公路霧中連續髮夾彎下坡',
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
  maps,
  osmMeta,
  selectedMapId,
  direction,
  timeOfDay,
  weather,
  aiLevel,
  onSelectMap,
  onChangeDirection,
  onChangeTimeOfDay,
  onChangeWeather,
  onChangeAiLevel,
  onRefreshOsm,
  onAddCustomMap,
  onStartRace,
  onClose,
}) => {
  const [showImport, setShowImport] = useState(false);
  const [jsonInput, setJsonInput] = useState(SAMPLE_HK_MAP);
  const [importError, setImportError] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [syncNote, setSyncNote] = useState<string | null>(null);

  const totalTracks = getTotalTrackCount(maps);
  const activeMap = maps.find((m) => m.id === selectedMapId) ?? maps[0];

  const handleImport = () => {
    try {
      const parsed = parseCustomMapJSON(jsonInput);
      onAddCustomMap(parsed);
      onSelectMap(parsed.id);
      setImportError(null);
      setShowImport(false);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'JSON 解析失敗');
    }
  };

  const triggerOsmRefresh = async (id: 'haruna' | 'tuen-mun-road') => {
    setSyncingId(id);
    setSyncNote(null);
    try {
      await onRefreshOsm(id);
      setSyncNote(`✅ 已從 OpenStreetMap Overpass API 同步最新真實路線！`);
    } catch (err) {
      setSyncNote(`⚠️ ${err instanceof Error ? err.message : 'Overpass 連線失敗'}（目前使用內建真實 GPS 路線）`);
    } finally {
      setSyncingId(null);
    }
  };

  const directionLabels = (mapId: string): [string, string] => {
    if (mapId === 'haruna') return ['下坡（榛名湖→伊香保）', '上坡（伊香保→榛名湖）'];
    if (mapId === 'tuen-mun-road') return ['往屯門（汀九→小欖）', '往荃灣（小欖→汀九）'];
    return ['正向', '反向'];
  };

  const [fwdLabel, revLabel] = directionLabels(activeMap.id);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            <MapIcon size={20} color="#ff3d68" />
            精選賽道（{maps.length} 張地圖 / {totalTracks} 條路線 · 支援 OpenStreetMap）
          </h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="icon-btn" onClick={() => setShowImport(!showImport)}>
              <PlusCircle size={15} /> {showImport ? '返回賽道列表' : '匯入自訂地圖 JSON'}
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
                  <span style={{ fontSize: 12, color: '#94a3b8' }}>路線方向：</span>
                  <button
                    className={`tab-btn ${direction === 'forward' ? 'active' : ''}`}
                    onClick={() => onChangeDirection('forward')}
                  >
                    {fwdLabel}
                  </button>
                  <button
                    className={`tab-btn ${direction === 'reverse' ? 'active' : ''}`}
                    disabled={!activeMap.bidirectional}
                    onClick={() => onChangeDirection('reverse')}
                  >
                    {revLabel}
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

                  <span style={{ fontSize: 12, color: '#94a3b8', marginLeft: 8 }}>天氣：</span>
                  <button
                    className={`tab-btn ${weather === 'dry' ? 'active' : ''}`}
                    onClick={() => onChangeWeather('dry')}
                  >
                    ☀️ 晴朗
                  </button>
                  <button
                    className={`tab-btn ${weather === 'rain' ? 'active' : ''}`}
                    onClick={() => onChangeWeather('rain')}
                  >
                    🌧️ 雨天（水窪反光）
                  </button>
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

              {syncNote && (
                <div
                  style={{
                    background: 'rgba(56,189,248,0.14)',
                    border: '1px solid rgba(56,189,248,0.35)',
                    borderRadius: 10,
                    padding: '8px 12px',
                    fontSize: 12,
                    marginBottom: 12,
                  }}
                >
                  {syncNote}
                </div>
              )}

              {/* Curated 3-Map Showcase Cards */}
              <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))' }}>
                {maps.map((m) => {
                  const meta = DIFFICULTY_META[m.difficulty];
                  const best = save.bestTimes[`${m.id}_${m.bidirectional ? direction : 'forward'}`];
                  const isSel = m.id === activeMap.id;
                  const isOsmTrack = m.id === 'haruna' || m.id === 'tuen-mun-road';
                  const osmInfo = osmMeta[m.id];

                  return (
                    <div
                      key={m.id}
                      className={`item-card ${isSel ? 'selected' : ''}`}
                      onClick={() => onSelectMap(m.id)}
                      style={{ cursor: 'pointer', padding: 14, gap: 8 }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <strong style={{ fontSize: 18 }}>{m.name}</strong>
                        <span className="pill-tag" style={{ background: meta.badgeBg, color: meta.color }}>
                          {meta.label}
                        </span>
                      </div>

                      <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.5 }}>{m.subtitle}</div>

                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {isOsmTrack && (
                          <span className="pill-tag" style={{ background: 'rgba(56,189,248,0.2)', color: '#38bdf8' }}>
                            <Globe size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                            {osmInfo?.source === 'osm-overpass'
                              ? `OSM 即時節點 (${osmInfo.nodeCount}點 · ${osmInfo.realLengthKm}km)`
                              : osmInfo?.source === 'osm-baked'
                              ? `OSM 烘焙數據 (${osmInfo.nodeCount}點 · ${osmInfo.realLengthKm}km)`
                              : 'OSM 真實地理座標 (WGS84)'}
                          </span>
                        )}
                        {m.hazards.length > 0 && (
                          <span className="pill-tag" style={{ background: 'rgba(251,191,36,0.18)', color: '#fde047' }}>
                            {m.hazards[0].label}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginTop: 4 }}>
                        <span style={{ color: '#fbbf24' }}>WR {formatTime(m.wrTimeSec)}</span>
                        <span style={{ color: best ? '#4ade80' : '#94a3b8' }}>
                          {best ? `最佳 ${formatTime(best)}` : `目標 ${formatTime(m.targetTimeSec)}`}
                        </span>
                      </div>

                      {isOsmTrack && (
                        <button
                          className="btn-secondary"
                          disabled={syncingId === m.id}
                          style={{ padding: '6px 10px', fontSize: 11, justifyContent: 'center', marginTop: 4 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerOsmRefresh(m.id as 'haruna' | 'tuen-mun-road');
                          }}
                        >
                          <RefreshCw size={12} />
                          {syncingId === m.id ? '正在從 OpenStreetMap 下載...' : '即時從 OpenStreetMap 更新道路數據'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div style={{ fontSize: 11, color: '#64748b', marginTop: 12 }}>
                🗺️ 榛名山與屯門公路路線資料來源：© OpenStreetMap contributors (ODbL) · 海拔來源：Open-Meteo Elevation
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
              已選：<strong>{activeMap.name}</strong>（{direction === 'reverse' ? revLabel : fwdLabel} ·{' '}
              {weather === 'rain' ? '🌧️ 雨天' : '☀️ 晴朗'} · AI Lv.{aiLevel}）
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
