# 隔日沖模組 PROGRESS

分支：`feature/nextday`（從 `main` edc7585 開出）

## M0 可行性測試（2026-12-13）

### 完成項目

| 驗收項 | 結果 | 說明 |
|---|---|---|
| 富邦頁面抓取與解析 | ✅ 本機通過／⏳ Netlify 待驗 | 本機 `curl` 與 Node `fetch` 均 200，Big5。`parseBranchPage` 解出股名與張數（買超、賣超各 50 檔）。Netlify 端要部署後呼叫 `/.netlify/functions/nextday-probe` |
| 股名在腳本內 | ✅ | 一般股票為 `GenLink2stk('AS1802','台玻')`；ETF 為 `<a>…Link2Stk('00712')…>00712名稱</a>`。兩種格式都已解析 |
| 歷史日期回補 | ✅ | `e=YYYY-M-D&f=YYYY-M-D` 可指定單日，實測 2026-12-01、2026-09-01、2025-12-01 都有資料，且內容與當日不同 |
| 背景函式方案 | ⏳ 需克拉克確認 | 本機無法查方案。Netlify 文件說明舊版方案除 Enterprise 外不支援背景函式；新的 credit 制方案依等級而定。**備案**：每日收集只抓 5 個分點頁（每頁約 0.1–0.2 秒），放在 30 秒內的排程函式即可；背景函式只在大量回補時需要，回補也可以改成本機執行腳本 |
| 5 個分點代號 | ✅ 全部正確 | 依富邦 `/z/js/zbrokerjs.djjs` 券商清單：9268 凱基-台北、9217 凱基-松山、9875 元大-土城永寧、8440 摩根大通、1440 美林。5 個 zgb0 頁都回應正確分點並有資料。無效代號（9800/9999）回 0 列 |
| 夜盤來源 | ✅ | 期交所 OpenAPI `https://openapi.taifex.com.tw/v1/DailyMarketReportFut`，`Contract=TX`、`TradingSession=盤後`。**注意日期慣例**：盤後列的 Date 是所屬交易日（夜盤 12/10 15:00–12/11 05:00 標為 20261211），漲跌以前一交易日結算價為基準。歷史資料可用 `POST /cht/3/futDataDown` CSV（Big5） |
| 費半來源 | ✅ | FinMind `dataset=USStockPrice&data_id=^SOX`（repo 已使用 FinMind）。備援：Nasdaq API `api.nasdaq.com/api/quote/SOX/historical?assetclass=index`。Yahoo 回 429、Stooq 要瀏覽器 JS 驗證，不採用 |
| `/nextday` 網址 | ✅ build／⏳ 部署待驗 | 新增佔位 `nextday.html`，`vite build` 產出 `dist/nextday.html`。Netlify 預設會把 `/nextday` 對到 `nextday.html`，repo 沒有 `_redirects` 或 SPA 全導向規則 |

### 其他發現（供 M1 使用）

- `zgb0` 單位：`c=E` 是張數，`c=B` 是金額（**仟元**）。S1 門檻「淨買 ≥ 3,000 萬元」等於 `c=B` 淨額 ≥ 30,000。
- `zgb0` 只列買超、賣超前 50 檔。凱基-台北當日前段多為 ETF，所以篩普通股後實際剩下的檔數較少。
- `zco0.djhtm?a={code}&b={branch}&BHID={broker}`：單一分點對單一個股的逐日買賣（近 20/40/60 日）。**可用來補「隔天不在榜上」的回吐率**，不用當 0。
- `zco_{code}.djhtm`：個股前 15 大買超／賣超分點與佔成交比重，可用來算 S4 集中度。
- `zcn_{code}.djhtm`：融資融券欄位已確認：日期（民國）、資買、資賣、現償、資餘、資增減、限額、使用率、券賣、券買、券償、券餘、券增減、券資比、相抵。
- robots.txt 回 404（沒有限制規則）。

### 新增／變更檔案

- `docs/nextday/PLAN.md`（計畫書副本）、`docs/nextday/PROGRESS.md`
- `config/branches.json`
- `netlify/functions/lib/nextday/sources/fubon.mjs`：分點明細網址、Big5 解碼、解析
- `netlify/functions/nextday-probe.mjs`：M0 探測端點（手動呼叫，無排程，M1 後可刪）
- `nextday.html`、`src/nextday/main.js`、`src/nextday/App.vue`（佔位頁）
- `test/nextday/fubon.test.mjs`、`test/nextday/fixtures/*`（2026-12-11 真實樣本）
- `vite.config.js`：只加入 `build.rollupOptions.input`
- `package.json`：只新增 `test:nextday`，並串進 `test`

### 驗證結果

- `npm test`：通過（含 nextday 4 項）
- `npm run build`：通過，產出 `index.html` 與 `nextday.html`
- 本機呼叫 `nextday-probe` handler：凱基-台北（近一日）、元大-土城永寧（2026-12-01）都回 200，各 50/50 列，股名正確

### 未解問題（需克拉克決定）

1. **Netlify 驗證**：需要部署 `feature/nextday`（branch deploy 或 deploy preview）後打開
   `/.netlify/functions/nextday-probe` 與 `/nextday`，確認雲端 IP 也抓得到富邦頁面。
2. **背景函式**：請確認 Netlify 方案是否支援。不支援就採用上面的備案。
3. **使用條款**：富邦 e-Broker 頁面與 fubon.com 沒找到明確的轉載或自動抓取條款。另外，repo 內 `lib/finmind.mjs` 的註解寫過不用券商看盤網站當爬蟲來源。是否接受「低頻、個人使用、快取」的做法，請確認。
4. **大盤濾網 M**：夜盤與費半是計畫書 3.7 節的條件。如果要簡化（例如只看加權指數和 20 日線），屬於改規格，請指示。
5. 本機 Node 是 v26，`engines` 要求 <23。這次測試沒有受到影響，Netlify 實際用 20.18.1。

### 下一步

- 上面第 1–3 點確認後進入 M1（資料收集：branchDaily／stockDaily 寫入新的 Blobs store、排程、缺漏標示）。
