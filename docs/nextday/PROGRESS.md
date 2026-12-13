# 隔日沖模組 PROGRESS

分支：`feature/nextday`（從 `main` edc7585 開出）

## M0 可行性測試（2026-12-13）

### 完成項目

| 驗收項 | 結果 | 說明 |
|---|---|---|
| 富邦頁面抓取與解析 | ✅ 本機與 Netlify 皆通過 | 2026-12-13 draft deploy `https://nextday-m0--tw-daytrade.netlify.app` 呼叫 `nextday-probe`：5 個分點近一日、元大-土城永寧 2026-12-01、凱基-台北金額頁 2025-12-01 都是 50/50 列、股名正確，每次 0.2–1.2 秒 |
| 股名在腳本內 | ✅ | 一般股票為 `GenLink2stk('AS1802','台玻')`；ETF 為 `<a>…Link2Stk('00712')…>00712名稱</a>`。兩種格式都已解析 |
| 歷史日期回補 | ✅ | `e=YYYY-M-D&f=YYYY-M-D` 可指定單日，實測 2026-12-01、2026-09-01、2025-12-01 都有資料，且內容與當日不同 |
| 背景函式方案 | ✅ 已決定 | 克拉克為 Netlify 免費方案，不用背景函式。改用排程函式（收集、計分分開，各 ≤30 秒）＋本機回補腳本，PLAN §6 已更新 |
| 5 個分點代號 | ✅ 全部正確 | 依富邦 `/z/js/zbrokerjs.djjs` 券商清單：9268 凱基-台北、9217 凱基-松山、9875 元大-土城永寧、8440 摩根大通、1440 美林。5 個 zgb0 頁都回應正確分點並有資料。無效代號（9800/9999）回 0 列 |
| 夜盤來源 | 取消 | 2026-12-13 克拉克決定不使用。曾測過期交所 OpenAPI `DailyMarketReportFut` 可用，僅留作紀錄 |
| 費半來源 | 取消 | 同上，不使用。曾測過 FinMind `USStockPrice ^SOX` 可用；Yahoo 回 429、Stooq 有 JS 驗證 |
| `/nextday` 網址 | ✅ | draft deploy 上 `/nextday` 回 200 並顯示佔位頁，首頁 `/` 正常 |

### 其他發現（供 M1 使用）

- `zgb0` 單位：`c=E` 是張數，`c=B` 是金額（**仟元**）。S1 門檻「淨買 ≥ 3,000 萬元」等於 `c=B` 淨額 ≥ 30,000。
- `zgb0` 只列買超、賣超前 50 檔。凱基-台北當日前段多為 ETF，所以篩普通股後實際剩下的檔數較少。
- `zco0.djhtm?a={code}&b={branch}&BHID={broker}`：單一分點對單一個股的逐日買賣（近 20/40/60 日）。**可用來補「隔天不在榜上」的回吐率**，不用當 0。
- `zco_{code}.djhtm`：個股前 15 大買超／賣超分點與佔成交比重，可用來算 S4 集中度。
- `zcn_{code}.djhtm`：融資融券欄位已確認：日期（民國）、資買、資賣、現償、資餘、資增減、限額、使用率、券賣、券買、券償、券餘、券增減、券資比、相抵。
- robots.txt 回 404（沒有限制規則）。
- Netlify 函式執行環境實測是 Node v24.24.0（`NODE_VERSION=20.18.1` 只影響 build），`TextDecoder('big5')` 可用。
- 個股代號 4 碼不代表普通股（例如 `0050` 是 ETF）。M1 要用證交所、櫃買的證券清單判斷普通股。
- 本機 netlify-cli 已由 15.10.0 升級到 27.29.0（舊版在 Node 26 會當掉），經克拉克同意。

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

1. ~~Netlify 驗證~~：已通過（見上表）。
2. ~~背景函式~~：已決定（免費方案，改用排程函式＋本機回補）。
3. **使用條款**：富邦 e-Broker 頁面與 fubon.com 沒找到明確的轉載或自動抓取條款。另外，repo 內 `lib/finmind.mjs` 的註解寫過不用券商看盤網站當爬蟲來源。是否接受「低頻、個人使用、快取」的做法，請確認。
4. **大盤濾網 M**：已決定不用夜盤與費半，PLAN 3.7 已更新。原本「偏空」（不做多）只靠這兩項判斷，拿掉後只剩「加權在 20 日線上 → 偏多／線下 → 中性」，沒有偏空狀態。這樣是否可以？或要改用其他條件（例如加權當日跌幅）？M2 前確認即可，不擋 M1。
5. 本機 Node 是 v26，`engines` 要求 <23。這次測試沒有受到影響。Netlify build 用 20.18.1，函式執行環境是 v24.24.0。

### 下一步

- 上面第 1–3 點確認後進入 M1（資料收集：branchDaily／stockDaily 寫入新的 Blobs store、排程、缺漏標示）。

## M1 資料收集（2026-12-14，程式完成，驗收待正式上線）

### 完成項目

- 證交所解析 `sources/twse.mjs`：MI_INDEX（個股行情、加權指數、漲跌家數）、T86（外資含外資自營商；自營商分自行買賣與避險）、MI_MARGN、FMTQIK（20 日線）、處置公告、上市公司清單（普通股與產業別）。
- 櫃買解析 `sources/tpex.mjs`：每日行情、三大法人（欄位名重複，依位置取值並檢查欄數 24）、融資融券、處置公告、上櫃公司清單。
- 富邦：張數頁與金額頁合併成一筆分點資料，只出現在其中一頁的單位記 null；回應的資料日期或分點代號與要求不符就記為 error。
- `collect.mjs`：
  - 每個來源存成獨立的 part，各自記狀態（ok／nodata／error／skipped）。
  - 先抓上市、上櫃行情判斷是否開盤，休市就停止。
  - 證交所依序抓、每次間隔 1.5 秒；富邦依序抓、間隔 0.5 秒、逾時 8 秒；三組來源之間並行。
  - 總時限 22 秒，未抓的來源留給下一次。
  - 重跑同一天時只補抓不是 ok 的來源。
- `store.mjs`：新的 Blobs store `nextday`，key 規則：
  - `day/{date}/{status|stocks|branches|market}.json`
  - `day/{date}/part/*`
  - `day/{date}/raw/*.html`（富邦原始頁）
  - `ref/companies.json`（7 天更新一次）
  - `index/dates.json`
- `nextday-collect.mjs`：排程 UTC 10:30、14:30（台灣 18:30、22:30），週一到週五。現有 18:00 的排程不動。
- `nextday-data.mjs`：唯讀端點，可查索引、單日狀態、market／stocks／branches，也能用 `code` 篩單一個股。
- `scripts/nextday-backfill.mjs`：本機回補，支援 `--from/--to`、`--dates`、`--force`、`--dry-run`。
- 刪除 M0 的 `nextday-probe.mjs`。
- `config/nextday.json`：收集參數與大盤濾網門檻（起始假設）。

### 驗證結果

- `npm test` 通過（nextday 21 項，含解析、部分來源失敗、重跑補抓、休市、富邦日期不符）。`npm run build` 通過。
- 本機 dry-run 抓真實資料：
  - 2026-12-11、2026-12-10 都完整，普通股 1,983 檔，分點列 708／737 列，各約 8 秒。
  - 2026-12-13（週日）判斷為休市，0.1 秒結束。
- 抽查 2026-12-11 的 2344 華邦電：
  - 凱基-台北 4,087／2,472／1,615、摩根大通 1,751／813／938、美林 1,861／959／902，和富邦 `zco` 頁一致。
  - 融資餘額 77,095、融券 4,868，和富邦 `zcn` 頁一致。
- 富邦 `zco0`（單一分點歷史頁）同一天顯示 1,616 張，比 `zgb0` 多 1 張，推測是兩頁的進位方式不同。回吐率以 `zgb0` 為主，`zco0` 只用來補缺。
- draft deploy `https://nextday-m1--tw-daytrade.netlify.app`：函式打包正常，`nextday-data` 回空索引，`nextday-collect` 用網址呼叫回 403（排程函式本來就不能用網址觸發）。

### 未解問題

1. **驗收需要正式上線**：排程只在 production 執行。要 merge 到 main 並部署（或由克拉克 push），也要決定要不要先用回補把過去 5 個交易日寫進 `nextday` store。
2. 公司清單只有「目前」的資料。回補歷史日期時，已下市的公司不會出現（倖存者偏差），M3 統計時要注意。
3. 處置股只保留 T 日當天仍有效、或之後才開始的期間；S1「非處置股」要看 T 日還是 T+1 日，M2 前確認。

### 下一步

- 正式上線後連續觀察 5 個交易日，每天看 `nextday-data` 索引確認 `complete`，再抽查 10 筆。
- 驗收通過後進入 M2。
