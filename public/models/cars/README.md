# 自訂 3D 車模替換目錄 (`public/models/cars/`)

本遊戲預設使用輕量化程式化 3D 車模（8 種跑車／山道車身外型，零等待即可遊玩）。
如果你想替換成自己的高精 `.glb` 車模（例如 Sketchfab CC BY 4.0 開源車模），只需：
1. 將檔案命名為對應車輛 ID 並放進 `public/models/cars/`
2. 將該 ID 加入同目錄的 `manifest.json` 的 `"available"` 陣列中（例如 `{"available": ["shanshen86"]}`）即可自動載入：

- `honglian.glb`（紅蓮）
- `bairen.glb`（白刃）
- `feiyue.glb`（緋月）
- `qingsun.glb`（青隼）
- `yinyi.glb`（銀翼）
- `kuangxi.glb`（狂犀）
- `duya.glb`（毒牙）
- `yefenghuang.glb`（夜鳳凰）
- `leiting.glb`（雷霆）
- `chitu.glb`（赤兔）
- `zhanshen.glb`（戰神）
- `xiuluo.glb`（修羅）
- `shanshen86.glb`（山神 86）
- `yunbao.glb`（雲豹）
- `jifeng.glb`（疾風）
- `huxiao.glb`（虎嘯）
- `polang.glb`（破浪）
- `yecha.glb`（夜叉）
- `hidden-omega.glb`（隱藏車）
