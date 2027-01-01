# Classic Car & Environment Assets Guide (`README_ASSETS.md`)

本專案採用 **Vanilla Three.js + React + TypeScript + Vite**，支援將高品質免費外部 `.glb` 車輛模型與 `.hdr` 環境光貼圖直接放入 `public/` 目錄並自動偵測載入（**若尚未放入檔案，程式會自動安全 fallback 到內建 PBR 經典車款程式模型與 `RoomEnvironment`，不會崩潰**）。

---

## 1. 四部經典車 `.glb` 模型（放於 `public/models/`）

請將下載並優化後的 `.glb` 模型依以下檔名放入 `public/models/`：

1. `public/models/ferrari-f40.glb` — **Ferrari F40**（目標車長 `4.36m`）
2. `public/models/porsche-930.glb` — **Porsche 930 Turbo**（目標車長 `4.29m`）
3. `public/models/skyline-r32.glb` — **Nissan Skyline GT-R R32**（目標車長 `4.54m`）
4. `public/models/bmw-e30-m3.glb` — **BMW E30 M3**（目標車長 `4.35m`）
5. `public/models/skyline-kpgc10.glb` — **2000GT-R (KPGC10)**（銀白色・目標車長 `4.33m`，由 `node scripts/generate-kpgc10-glb.mjs` 生成）

### 免費模型來源
- **Sketchfab（篩選 Downloadable + Free / CC License，選擇 glTF / GLB 格式）**：https://sketchfab.com/
  - 分別搜尋：`Ferrari F40`、`Porsche 930 Turbo`、`Nissan Skyline GT-R R32`、`BMW E30 M3`
- **Three.js 官方範例參考模型（先測試載入管線用）**：
  - Repo: `mrdoob/three.js`
  - 檔案路徑：`examples/models/gltf/ferrari.glb`（可直接複製為 `public/models/ferrari-f40.glb` 測試管線）

---

## 2. 模型瘦身與壓縮（建議每部車 ≤ 5–10 MB）

若下載的 `.glb` 檔案過大或貼圖為 4K PNG，建議使用 `@gltf-transform/cli` 壓縮成 WebP 貼圖與精簡幾何：

```bash
npx @gltf-transform/cli optimize input.glb output.glb --texture-compress webp
```

- 本專案 `GLTFLoader` 已整合 `DRACOLoader`（支援 Draco 壓縮網格，自動使用 Three.js 官方 Draco decoder 路徑）。
- 放好 `.glb` 後直接執行 `npm run dev` 或 `npm run build`，Vite 會自動掃描 `public/models/` 並載入模型，無需手動改設定檔。

---

## 3. 室外／賽道 HDRI 環境貼圖（放於 `public/env/`，可選）

- 路徑：`public/env/track.hdr`
- 免費來源：**Poly Haven**（CC0 免費 HDRI，建議下載 1K 或 2K `.hdr`）：https://polyhaven.com/hdris
- **自動 Fallback**：若未放入 `public/env/track.hdr`，渲染器初始化時會自動使用 Three.js 內建的 `RoomEnvironment`（經由 `PMREMGenerator` 預先烘焙一次，絕不在 render loop 重建）。

---

## 4. 車底軟陰影貼圖（放於 `public/textures/`）

- 路徑：`public/textures/contact-shadow.png`（本倉庫已預先生成一張柔和徑向漸層透明 PNG）
- **自動 Fallback**：若該檔案被刪除或缺失，`src/cars/carRigBuilder.ts` 會自動以 Canvas 生成等效的徑向漸層陰影貼圖。

---

## 5. 可選參考賽車物理開源倉庫

- **R3F + cannon-es**：`pmndrs/racing-game`
- **Vanilla Three.js + cannon-es**：`icurtis1/raycast-vehicle`

---

## 6. 開發期除錯工具

- **GLB 結構檢查器**：在瀏覽器網址加上 `?inspectGlb=1`（或在 dev Console 執行 `window.__inspectClassicCarGlbs()`），即會以 `GLTFLoader + DRACOLoader` 掃描 `public/models/`，印出所有 mesh／material 名稱、Bounding Box 尺寸、車頭朝向、FL/FR/RL/RR 輪胎樞軸中心與缺失檔案警告。
- **車輪對齊除錯熱鍵**：比賽中按下 **`G`** 鍵（或網址加 `?debugWheels=1`），會在畫面左上角／Console 印出 4 條車輪相對於車身原點的世界座標，方便驗證 `.glb` 車輪有否浮空或偏移。
