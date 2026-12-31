# 山道甩尾 3D (Touge Drift 3D)

一款受《山道甩尾》啟發、從零以 **Three.js + React + TypeScript + Vite** 獨立重造的純前端 3D 網頁飄移賽車遊戲。免下載、點開即玩，支援電腦鍵盤與手機橫向觸控（PWA），可直接部署於 GitHub Pages。

## 特色內容

- **3 條精選招牌賽道 / 6 條雙向路線（支援 OpenStreetMap 真實路網）**
  1. **天橋陣（簡單）**：經典跨海日落高架天橋與海灣大彎。
  2. **榛名山（專家・OSM）**：取自 **OpenStreetMap 群馬縣道 33 號** 真實山道數據與海拔（下坡五連髮夾彎／上坡雙向）。
  3. **屯門公路（困難・OSM）**：取自 **OpenStreetMap 香港 9 號幹線**（汀九→深井→青龍頭→大欖→小欖往返雙向）。
  - 支援早上／傍晚／夜晚光影切換、瀏覽器一鍵從 Overpass API 即時同步 OSM 路線，並保留 **自訂地圖 JSON 匯入器**（附香港大帽山範例 `public/maps/example-tai-mo-shan.json`）。
- **4 部經典名車 PBR 實車管線（支援外部 `.glb` 熱替換＋賽中即時切換）**
  - **Ferrari F40**（`4.36m`）、**Porsche 930 Turbo**（`4.29m`）、**Nissan Skyline GT-R R32**（`4.54m`）、**BMW E30 M3**（`4.35m`）。
  - 採用 `SRGBColorSpace`＋`ACESFilmicToneMapping`＋`PCFSoftShadowMap`＋一次性 `PMREM`（`public/env/track.hdr` 或自動 fallback `RoomEnvironment`），支援 `MeshPhysicalMaterial` 清漆反光、透光車窗、中性輪軸四元數同步與車底軟陰影。
  - 下載免費 `.glb` 模型與瘦身方式詳見 [`README_ASSETS.md`](./README_ASSETS.md)。
- **5 大部件改裝與外觀客製化**
  - **引擎、車架、輪胎、懸吊、底盤**（Lv.0–Lv.5）＋ **5 合 1 套件合成台**。
  - **14 分類塗裝（25 款程序動態紋理）** ＋ **30 款尾焰特效**。
- **擬真街機駕駛物理（v4 Sim-Arcade Engine）**
  - **輪胎抓地力摩擦圓（Friction Circle）**：縱向加減速與橫向過彎共用抓地上限，重煞轉向出現 **推頭（Understeer）**、收油／入彎甩出 **甩尾（Oversteer）**。
  - **動態重量轉移（Weight Transfer）＆ 4 輪獨立懸掛**：即時前後重心分配（煞車前傾點頭、加速車尾下沉）與四輪獨立彈簧阻尼，過路肩與伸縮縫具真實車身呼吸感。
  - **6 速齒比扭力曲線與換檔回火（Backfire）**：高轉斷油換檔瞬間觸發排氣尾焰與爆裂回火聲。
  - **動態賽道與天氣**：支援 **晴朗／雨天（水窪鏡面反光＋濕滑抓地＋水花與雨絲）**、胎痕與煞車熱印、路肩草屑碎石、**氣流尾隨（Slipstream / Draft）** 吸尾加速。
  - **分層賽車音效**：4 層轉速與負載混合引擎聲（怠速／低轉／高轉／收油回壓）、漸進胎噪、碎石敲底、風噪、護欄回音反射（Convolver Reverb）及 **追尾／車內視角（C 鍵）** 低通濾波（LPF）差異與動態 FOV。
- **完整成長與長線玩法**
  - **單人挑戰（AI Lv.1–8）＆ 示範自動駕駛**
  - **6 級駕照考驗**（C / B / A / S / SS / 傳說駕照）
  - **每日 / 每週任務、7 日簽到、衝刺抽獎（純遊戲內貨幣）、40 地標台灣環島大富翁**
  - **8 首原創 Eurobeat 風格配樂**＋支援本機 MP3 匯入「我的音樂」。
  - **本地存檔與跨瀏覽器找回碼 (`TDRIFT1:...`)**

## 本機開發

```bash
npm install
npm run dev
```

## 建置與部署

```bash
npm run build
```

本倉庫已內建 `.github/workflows/deploy.yml`，推送至 `main` 分支即會自動建置並部署至 GitHub Pages。
