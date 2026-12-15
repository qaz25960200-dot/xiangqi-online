# 象棋對弈 — 真人連線版（可部署雲端）

兩個人連線下象棋的完整程式：**沒有任何象棋引擎、沒有電腦對手**，純粹真人對真人。
一人建立對局拿到 6 碼代碼，另一人打開同一個網址輸入代碼加入同一局，伺服器驗證每一步並即時同步（前端每 2 秒輪詢）。

- 純 Node.js（>= 18），**零外部相依**，只用內建模組，`node server.js` 就能跑。
- 對局由伺服器權威管理：座位、回合、象棋規則合法性、將軍／絕殺／困斃判定都在伺服器端。
- 功能：建立對局（選執紅／執黑）、輸入代碼加入、座位滿時觀戰、認輸、提和（對方同意才和局）、再來一局（自動換邊＋新代碼，雙方自動切換）。

## 本機怎麼跑

```bash
node server.js          # 預設 port 8080
# 或指定 port：
PORT=3000 node server.js
```

打開 http://localhost:8080 ，兩個人（或開兩個瀏覽器分頁／無痕視窗模擬）就能建局、加入、對弈。

## 部署到 Render（免費版，免寫程式，最推薦）

1. 先把這個資料夾的檔案放上 GitHub：
   - 到 github.com 登入 → 右上「+」→ New repository → 取名 `xiangqi-online` → Create。
   - 在 repo 頁面點「uploading an existing file」，把本資料夾裡所有檔案（含 `public/` 資料夾）拖上去 → Commit changes。
   - （資料夾裡已有 `render.yaml`，Render 會自動讀設定。）
2. 到 render.com 登入 → New → **Web Service** → 選剛才的 GitHub repo（第一次要授權 Render 連 GitHub）。
3. 設定確認：
   - Plan 選 **Free**
   - Build Command：留空（沒有相依要安裝）
   - Start Command：`node server.js`
4. 按 Create Web Service，等它部署完成（約 1–3 分鐘），會得到一個網址，例如 `https://xiangqi-online-xxxx.onrender.com`。
5. 把網址傳給對方：你打開網址建局、把 6 碼代碼給他，他打開同一個網址輸入代碼加入，就能開下。

## 部署到 Google Cloud Run（有 Dockerfile，免費額度內）

需要先在電腦安裝 Google Cloud CLI 並登入、選好專案，然後在本資料夾執行：

```bash
gcloud run deploy xiangqi-online \
  --source . \
  --region asia-east1 \
  --allow-unauthenticated
```

部署完成會回傳一個 `https://xiangqi-online-....run.app` 網址，一樣把網址給對方、建局、傳代碼、加入即可。
（Cloud Run 會依 `Dockerfile` 建置；程式讀 `process.env.PORT`，與 Cloud Run 的要求相容。）

## 檔案結構

```
xiangqi-online/
├── server.js        # 伺服器：HTTP + 全部 API + 對局狀態（記憶體 Map）
├── rules.js         # 象棋規則模組，前後端共用（伺服器用它驗證每步）
├── package.json     # 只定義 npm start
├── Dockerfile       # Cloud Run / 其他容器平台用
├── render.yaml      # Render 一鍵設定（free web service）
├── TEST.md          # 本機實測紀錄（建局→加入→落子→認輸→rematch 全流程）
└── public/
    ├── index.html   # 大廳 / 等待畫面 / 對弈畫面
    ├── style.css    # 深色主題、手機版面
    └── app.js       # 前端邏輯、棋盤渲染、2 秒輪詢同步
```

API（皆為 JSON POST）：`/api/create`、`/api/join`、`/api/state`、`/api/move`、`/api/resign`、`/api/draw`、`/api/rematch`（state 也支援 GET query）。

## 已知限制（先講清楚）

- **對局只存伺服器記憶體**：伺服器重啟、休眠喚醒、重新部署，都會清空進行中的對局，舊代碼會失效，需要重新建局。
- **Render 免費版會休眠**：閒置約 15 分鐘後自動休眠，下一個人打開網址要等約 1 分鐘喚醒；喚醒後先前的對局已被清空。
- 沒有帳號系統：靠「代碼＋加入時發的 token」認座位，token 存在瀏覽器 localStorage；清掉瀏覽器資料就無法回到原座位。
- 觀戰者用同一個代碼加入（座位滿時自動轉觀戰），觀戰不能落子。
- 棋盤為簡化格線樣式（無楚河漢界字樣與九宮斜線裝飾），規則判定完整：車馬象士將炮兵走法、馬腿、象眼、炮架、九宮、過河、將帥照面、走完不能送將、無合法步判負（困斃算輸）。

## 實測

本機完整流程實測 13/13 通過（建局、加入、搶先落子被拒、非法著法被拒、雙方合法落子、觀戰被拒、認輸、rematch 換邊），詳見 `TEST.md`。
