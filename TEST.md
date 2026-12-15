# 實測紀錄（2026-12-15）

本機以 `PORT=18080 node server.js` 啟動後，用 Node 測試腳本依序呼叫 API，結果 **13/13 全部通過**：

| # | 步驟 | 結果 |
|---|------|------|
| 1 | create 建立對局（紅方「小凡」） | PASS，產生 6 碼代碼 DS734B（字元避開 0/O/1/I） |
| 2 | 建立者執紅、狀態 waiting | PASS |
| 3 | join 第二人（「同事」）認領黑方 | PASS，狀態轉 playing |
| 4 | 黑方搶先落子 | PASS，被拒：「還沒輪到你。」 |
| 5 | 紅方非法著法（兵一次走兩格） | PASS，被拒：「這一步不符合象棋規則。」 |
| 6 | 紅方合法落子：炮 (7,7)→(7,4)（炮二平五） | PASS，棋譜寫入，回合換黑 |
| 7 | 黑方合法落子：馬 (0,7)→(2,6) | PASS，棋譜寫入，回合換紅 |
| 8 | 第三人加入 | PASS，以觀戰（spectator）加入 |
| 9 | 觀戰者落子 | PASS，被拒：「你沒有座位，不能落子。」 |
| 10 | 紅方認輸 | PASS，status=finished、winner=black、endReason=resign |
| 11 | rematch | PASS，產生新代碼 M76KKV |
| 12 | rematch 換邊 | PASS，新局紅方=同事、黑方=小凡，狀態 playing |
| 13 | 舊局 state 輪詢 | PASS，帶 rematchCode，前端可自動切換新局 |

另外驗證：首頁 `/` 正常回傳 HTML；server.js / rules.js / public/app.js 皆通過 `node --check` 語法檢查。

未實測項目：將軍/絕殺/困斃的完整終局判定只經過 rules.js 的合法步計算路徑（無合法步即判負），未打完一整盤到絕殺；和棋流程（提和→對方同意）已實作於 /api/draw，測試腳本未涵蓋。
