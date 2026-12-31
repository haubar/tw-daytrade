# 阿韭衝衝衝判斷器（TW Day-Trade Scanner）

台股全市場盤後篩選工具，用免費公開資料計算「量能異常／跳空幅度／相對大盤強弱勢／三大法人買賣超」四大因子，產生隔日觀察名單。**僅供參考，不構成投資建議，當沖有資格與風險限制，請自行評估。**

## 技術棧

| 層 | 技術 |
|---|---|
| 前端 Dashboard | Vue 3 + Vite（靜態部署於 Netlify） |
| 資料抓取／運算 | Netlify Functions（Node.js） |
| 自動排程 | Netlify Scheduled Functions（收盤後自動觸發） |
| 資料儲存 | Netlify Blobs |

## 資料來源

- **上市**：TWSE OpenAPI `https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL`（已用即時資料驗證欄位）
- **上櫃**：TPEx OpenAPI（欄位待部署後驗證，見下方「已知限制」）
- **三大法人買賣超（上市）**：TWSE T86 日報（JSON 版本，見下方「重要修正」章節），一次涵蓋全市場上市股票
- **三大法人買賣超（上櫃候選）**：[FinMind](https://finmindtrade.com/) `TaiwanStockInstitutionalInvestorsBuySell`，只對「第一輪觀察榜裡的上櫃股票」查詢（見下方「上櫃法人因子」說明），不是全市場
- **TAIEX 指數**：TWSE OpenAPI `MI_INDEX`，抓取失敗時退回用全市場成交值加權平均漲跌幅估計

## 基準回測（部署後自動累積）

每個交易日掃描時，系統會以「前一交易日的多方觀察榜前 10 檔、等權重、隔日開盤買入並於收盤賣出」計算一筆基準績效。明確標記為不可現股當沖的上市股票會排除；缺少隔日開盤或收盤價格的股票會列為跳過，不會以假價格補值。

預設成本採手續費 0.1425%（每一買賣側）與股票現股當沖賣出交易稅 0.15%；實際手續費折扣依券商與帳戶而異，因此淨報酬僅是保守參考。證交所說明股票現股當沖交易稅 0.15% 的優惠適用至 2027-12-31，部署後應在政策變更時更新設定。

此功能從部署後開始每天累積。若要補回過去績效，可使用下方的 `backfill-backtest` 分批回填；其覆蓋範圍與限制請見「歷史回測回填」。

## 專案結構

```
tw-daytrade-scanner/
├── netlify.toml                          # Netlify 設定（含排程 cron）
├── package.json
├── README.md
├── docs/                                  # 專案規格、部署、測試與開發紀錄
├── src/
│   ├── main.js
│   ├── App.vue
│   ├── data/sampleScanResult.json          # 純範例資料
│   ├── styles/
│   │   ├── theme.css                   # Token 層：Tailwind @theme 設計 token（色彩/字體/圓角）
│   │   └── base.css                    # Base 層：引入 theme.css + 全域基礎規則
│   ├── utils/
│   │   ├── format.js                    # 共用格式化函式
│   │   └── filterWatchlist.js           # 觀察榜篩選邏輯（純函式，跟 Vue 無關方便測試）
│   └── components/
│       ├── ScoreBar.vue                 # 因子解剖條（簽名元素）
│       ├── WatchlistPanel.vue           # 多方/空方觀察榜面板
│       ├── StatusBar.vue                # 頂部狀態列
│       ├── FilterPanel.vue              # 成交量／股價／漲跌幅篩選面板
│       └── base/
│           ├── Badge.vue                 # 通用徽章（市場標籤等）
│           └── StatItem.vue              # 通用「標籤+數值」統計項目
└── netlify/functions/
    ├── scan.mjs                            # 【主要進入點】完整流程：抓取→讀取歷史累積庫→篩選→存入 Blobs
    ├── backfill-history.mjs               # 一次性手動補歷史資料工具（加速暖機，見下方說明）
    ├── backfill-backtest.mjs              # 分批回填上市市場歷史回測（見下方說明）
    ├── sync-trading-calendar.mjs          # 一次性手動同步 TWSE 官方交易日曆（見下方說明）
    ├── latest.mjs                           # 給前端呼叫：讀取 Blobs 裡最新一筆結果
    ├── backtest-latest.mjs                # 讀取最新一筆基準／歷史回測結果
    ├── fetch-daily-quotes.mjs             # 輔助 function：只抓今日行情（除錯用）
    ├── history-index.mjs                  # 歷史快照／回測索引與滾動統計
    ├── backfill-status.mjs                # 回填控制頁：列出缺少回測的交易日
    ├── data-source-stats.mjs              # 統計各資料源的成功／失敗比例
    ├── stock-win-rate.mjs                 # 個股歷史勝率排行
    └── lib/                                # Function 共用邏輯
        ├── normalize.mjs                   # 資料正規化：把不同來源／格式轉成統一格式
        ├── trading-day.mjs                  # 共用交易日邏輯：判斷週末、國定假日、產生候選交易日清單
        ├── trading-calendar.mjs             # 抓取並解析 TWSE 官方交易日曆公告
        ├── trading-calendar-cache.mjs        # 交易日曆的 Blobs 快取層（sync-trading-calendar.mjs 寫入、scan.mjs 讀取）
        ├── history.mjs                     # 現場抓取多天歷史資料（僅 backfill-history.mjs 使用）
        ├── volume-archive.mjs               # 歷史成交量的 Blobs 累積儲存層（scan.mjs 實際使用的歷史資料來源）
        ├── taiex.mjs                        # 真實 TAIEX 指數抓取（MI_INDEX 端點）
        ├── finmind.mjs                      # 上櫃股票法人資料（FinMind API，見下方說明）
        ├── factors.mjs                     # 因子計算：量能異常／跳空／相對強弱／法人買賣超／綜合評分／因子貢獻度
        ├── institutional.mjs                # 抓取三大法人買賣超日報
        ├── screen.mjs                      # 整合流程：串接以上模組，產生多方/空方觀察榜
        └── storage.mjs                      # Netlify Blobs 儲存層：存/讀最新結果與歷史備份
test/
├── functions/                              # Netlify Function 測試
├── unit/                                   # 純函式單元測試
└── visual/                                 # Playwright 視覺測試
```

## 歷史回測回填（上市市場）

`backfill-backtest.mjs` 會重建每個歷史訊號日的四因子多方榜：使用該日前 5 個交易日計算量能、當日跳空與相對強弱、同日 TWSE T86 法人買賣超，然後以隔日開盤買入／收盤賣出結算 Top 10 等權重策略。

對 TWSE 的請求改成**依序（不並行）**發出，避免同時發出多個請求觸發 TWSE 的併發限制（實測過：候選日期並行分批抓取時，逾時率很高，完全湊不出一個回測窗口）；代價是單次呼叫耗時變長，所以每次最多回填 **1 個訊號日**。第一次打開：

```text
https://你的站台.netlify.app/.netlify/functions/backfill-backtest
```

回應中的 `nextEndDate` 是下一批游標；把它帶入下一次網址即可一路往前補：

```text
/.netlify/functions/backfill-backtest?endDate=YYYY-MM-DD&days=1
```

**就算這批完全沒湊出任何回測窗口（例如 TWSE 逾時導致成功抓到的天數不夠），`nextEndDate` 也不會是 `null`**——會自動退回這批候選裡最舊的一天，讓下一次呼叫還能往前推進，不會卡住（這是實際踩過的 bug，已修正並補上測試）。

要回填約 6 個月（約 120 個交易日）需重複執行約 120 次（改成依序打之後，速度比原本並行版本慢，但成功率更穩定）。每次會依 `signalDate` 覆寫結果，所以中斷後可安全重跑同一批。

**資料覆蓋與限制**：此回填目前是 **TWSE-only**，使用量能／跳空／相對強弱／上市法人四因子；上櫃歷史行情、FinMind 歷史法人與歷史當沖資格尚未納入。歷史 TAIEX 目前以當日全市場加權漲跌幅代理值計算，與即時掃描在 TAIEX 抓取失敗時的降級邏輯一致。每筆結果都會標記 `marketCoverage: "TWSE-only"`，不可與全市場即時榜單混為相同覆蓋範圍。

## 關於歷史資料：為什麼改成「每天累積」而不是「現場抓好幾天」

部署到 Netlify 後實測發現，`scan.mjs` 因為有排程設定，屬於 Netlify 的 **Scheduled Function**，這類 function **不管用什麼方式呼叫，執行時間上限固定 30 秒，跟付費方案無關**。現場抓多天歷史資料（要對 TWSE 同一個端點發出好幾筆全市場資料的請求）是整個流程裡最花時間的部分，很容易撞到這個上限。

現在改成：`scan.mjs` 每次執行時，把「今天」的資料存進 Netlify Blobs 累積庫（`volume-archive.mjs`），下次執行時直接讀 Blobs 裡累積的紀錄當歷史資料，不用再現場跟 TWSE 要好幾天份資料。

**代價**：剛部署（或 Blobs 累積庫是空的）的前幾天，累積天數不夠 10 天，量能異常因子會先是中性值，其他三個因子仍正常運作。可以執行以下步驟加速暖機：

1. 部署完成後，用瀏覽器打開一次 `https://你的站台.netlify.app/.netlify/functions/backfill-history`（回補端點只接受瀏覽器直接打開或本站頁面發出的請求，curl 會得到 403，見 `netlify/functions/lib/origin-guard.mjs`）
2. 這支 function 會自動跳過週六日，找最近的交易日補進 Blobs 累積庫，並且**只補「還沒存過」的新日期**——重複打開幾次也不會補到重複的天，而是自動往更早的交易日繼續補
3. 因為它一樣要現場抓多天資料，一樣有機會逼近執行時間上限——如果逾時了不用緊張，讓 `scan.mjs` 每天自然執行個 2-3 次就會自己累積齊全，這支只是「加速」用，不是必需品

`history.mjs`（現場抓多天資料的舊邏輯）保留下來只給 `backfill-history.mjs` 使用，`scan.mjs` 本身已經不會呼叫它。

**關於非交易日（週六日）與盤後時間**：
- `scan.mjs` 如果在週末或交易所公告的休市日被手動或排程觸發，TWSE 端點仍可能回傳「最近一個交易日」的資料，但**不會**把這筆資料標記成「今天」寫進歷史累積庫——避免產生一筆假的非交易日資料，汙染量能異常因子的計算基礎
- `scan.mjs` 如果在**台灣時間下午 2 點前**被觸發，同樣不會寫入歷史累積庫——台股 13:30 收盤，太早查詢可能拿到還沒最終確認的盤後資料。排程本身設定在台灣時間 18:00 觸發（需晚於證交所 T86 法人日報發布時間），本來就會過這個檢查，這個限制主要是防呆使用者提早手動觸發測試的情況
- `backfill-history.mjs` 產生候選日期時就會跳過週六日，只找平日
- 以上判斷邏輯都來自同一個共用模組 `lib/trading-day.mjs`，避免各處各自寫一份容易長出不一致的行為
- 除了週末，也會排除已知的台股休市日。判斷來源有兩層：**優先**用 `sync-trading-calendar.mjs` 自動同步下來、存在 Blobs 裡的官方交易日曆（見下方「交易日曆自動同步」章節），**備援**才用 `lib/trading-day.mjs` 裡手動維護的 `EXCHANGE_HOLIDAYS_BY_YEAR` 靜態表。如果兩邊都沒有涵蓋到（例如清單裡沒有的年度、或還沒同步過），`getPastTradingDayCandidates` 會安全地當作「不是假日」處理，候選範圍頂多多找幾輪，不會產生錯誤結果（因為最終還是會用「回傳資料本身的日期」驗證）

## 交易日曆自動同步

原本 `lib/trading-day.mjs` 的休市日清單（`EXCHANGE_HOLIDAYS_BY_YEAR`）是手動維護的，每年要記得更新，容易忘記。現在改成可以自動從 TWSE 官方公告同步：

```bash
# 部署後打開一次即可，通常一年跑個一兩次就夠（TWSE 通常在年底前會公告下一年度的交易日曆）
https://你的站台.netlify.app/.netlify/functions/sync-trading-calendar
```

這支 function 會抓 TWSE OpenAPI 的 `/holidaySchedule/holidaySchedule` 端點（官方公告的開休市日期），解析出「真正的休市日」存進 Blobs（`lib/trading-calendar-cache.mjs`），依年度分開存放。`scan.mjs` 判斷「今天要不要把資料寫入歷史累積庫」時，會優先參考這裡同步下來的資料，`EXCHANGE_HOLIDAYS_BY_YEAR` 靜態表只在還沒同步過、或同步失敗時當備援，兩者是「或」的關係，不會互相蓋掉。

**判斷規則需要留意**：TWSE 這份公告清單裡，不是每一筆都是「休市日」——也包含像「農曆春節前最後交易日」「國曆新年開始交易日」這種提醒用的資訊性公告，那幾天實際上**有交易**。`lib/trading-calendar.mjs` 的 `isActualHoliday()` 用「說明文字包含『放假』或『補假』」「名稱包含『無交易』」判斷是不是真正的休市日，已經用實際 API 回傳的樣本資料驗證過解析結果（見 `_test-trading-calendar.mjs`）。

串接範圍涵蓋 `scan.mjs` 的歷史累積庫寫入防呆，以及 `backfill-history.mjs`／`backfill-backtest.mjs` 挑選候選交易日時使用的 `getPastTradingDayCandidates`——都會優先參考自動同步的資料，讀取失敗時優雅退回只用靜態表。

**如果 backfill-history 抓不到之前交易日的資料**：這支 function 的回應會附上 `debugInfo` 欄位，列出每個候選日期「送出去的參數」跟「實際拿回來的日期」，方便判斷問題出在哪：
- 如果每筆 `actualDate` 都一樣 → 曾經實測發生過：原本用的 `www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY_ALL?date=...` 端點不管 `date` 參數送哪一天，回傳的都是同一天資料，研判是 CDN 快取沒有把 `date` 算進快取鍵值。**已經改用 `MI_INDEX` 端點解決**（見下方說明），如果又遇到這個症狀，可能是 `MI_INDEX` 端點本身也開始出現同樣的問題，需要再進一步排查
- 如果大部分 `error` 顯示 `The operation was aborted due to timeout` → TWSE 對同一來源的併發請求數有限制，已經改成分批發送（每批 3 個，`BATCH_SIZE`）解決
- 如果 `actualDate` 都是 `null` → 回傳的資料格式可能跟預期不一樣，`MI_INDEX` 的回應結構解析不出東西（見 `parseMiIndexResponse` 的容錯設計）

遇到還是抓不到資料的狀況，把 `debugInfo` 的內容貼給開發者診斷。

**歷史資料端點的最終選擇（`history.mjs`，只給 `backfill-history.mjs` 使用）**：
```
https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=YYYYMMDD&type=ALLBUT0999NOTIND&response=json
```
這是走過彎路才確定下來的：一開始用 `STOCK_DAY_ALL` 端點，`date` 參數實測完全無效（不管送哪天都回傳同一天資料）；改用 `MI_INDEX` 端點後，`date` 參數確認有效（回傳資料的標題會標明實際對應的日期，跟送出去的參數吻合）。這個端點回應結構跟 `STOCK_DAY_ALL` 不一樣：不是單純的 CSV，是 JSON 包多個表格（`tables` 陣列），要找 `fields` 裡有「證券代號」的那個表格才是真正的資料；「漲跌」的正負號也是獨立欄位（用顏色 HTML 表示紅漲綠跌），跟漲跌幅度數字是分開的兩個欄位，需要合併判讀。

**scan.mjs 抓「今天」資料用的是完全不同的端點**（`https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL`，見上方「資料來源」章節），這個 openapi 子網域的端點只回傳最新資料，沒有 `date` 參數，不受這次的問題影響，不用跟著改。

## 關於「隔日沖分點因子」的重要說明

原本規劃第四個因子是「隔日沖券商分點買賣超」，但實測發現 TWSE 的分點查詢系統（`bsr.twse.com.tw`）**有圖形驗證碼保護**，無法在 Netlify Function 裡自動化查詢（自動繞過驗證碼本身也不是應該做的事）。

因此改用**三大法人買賣超日報**（外資＋投信＋自營商）取代：免費、有官方端點、可完全自動化、而且是全市場一次撈取（不需要「先篩選再逐檔查詢」的兩階段設計）。這不是真正的分點級資料，但是同樣屬於「有大額資金介入訊號」的免費籌碼面資料。

> **2026-12 更新：獨立的隔日沖模組（`/nextday.html`）**
> 後來另外做了一個獨立模組，以低頻、個人用途的方式讀取富邦網站的分點進出頁（伺服器端 Big5 解碼，不需要 JavaScript 渲染），並加上快取。它追蹤 5 個隔日沖分點，每天收盤後產生隔天當沖的觀察清單，再隔天回填實際結果做驗證，另外附趨勢參考標籤。這個模組不影響上面的現有掃描與畫面。
> - 使用教學：[`docs/nextday/USER_GUIDE.md`](docs/nextday/USER_GUIDE.md)
> - 規格與決策：[`docs/nextday/PLAN.md`](docs/nextday/PLAN.md)；資料格式：[`docs/nextday/SIGNAL_SCHEMA.md`](docs/nextday/SIGNAL_SCHEMA.md)
>
> **2026-12-17 更新：收進 sss（台股策略研究系統）**
> 原本放在 Cloudflare Workers 的 sss 已退役，有用的部分收進這裡：自選股「查看資料」新增**最近月營收**（證交所／櫃買官方 openapi）、**參考停損／停利（ATR，只是參考）**，注意股／處置股資料沒抓到時改寫「狀態未知」，不當成「沒有」。共用的資料原則（缺資料不填零、標資料日期、狀態、公式版本與未知項目）見 [`docs/DATA_PRINCIPLES.md`](docs/DATA_PRINCIPLES.md)。

> **2026-12-25 更新：驗證中心（`/validation.html`）**
> 把隔日沖驗證報表、首頁觀察榜回測、趨勢參考標籤的長期成績放在同一頁，用同一種格式（次數、平均、中位數、賺的比例、對照組）比較，附逐月圖。獨立建置（`vite build --mode validation`），不載入 PrimeVue 與 Tailwind，不影響另外兩頁的檔案大小；只讀既有 API，沒有新增端點。說明見 [`docs/nextday/USER_GUIDE.md`](docs/nextday/USER_GUIDE.md) 5.1。

> **2026-12-27 更新：拿掉「我的交易」**
> 2026-12-25 加的「我的交易」分頁與端點 `my-trades` 已移除。觀察分點頁「個股分點整理」的分數仍用 `lib/nextday/predict.mjs`。

### 重要修正：T86 端點改用 JSON 版本（原本的 HTML 版本幾乎每天都抓失敗）

部署後用 `data-source-stats.mjs` 統計工具實際算過去20個交易日的資料，發現法人買賣超**失敗率高達 100%**——20天全部失敗，其中17天的錯誤訊息是不正常的「失敗: null」。追查後確認根因：原本用的端點 `https://www.twse.com.tw/fund/T86?response=html`（少了 `/rwd/zh/` 路徑前綴）配 cheerio 解析 HTML 表格，實際上這不是 TWSE 目前正確服務的路徑，導致解析邏輯抓不到欄位、靜靜地回傳空結果，又沒有丟出明確例外，讓 `scan.mjs` 的錯誤分類邏輯把「解析出來是空的」誤判成「失敗: null」這種看起來像網路問題、實際上是格式問題的訊息。

已改用官方正確且結構穩定的 JSON 版本 `https://www.twse.com.tw/rwd/zh/fund/T86?date=...&selectType=ALL&response=json`（已用真實請求驗證過欄位跟資料），移除 cheerio 依賴，並把 `scan.mjs` 裡好幾處沒有依循 `ok`／`失敗` 開頭慣例的訊息措辭統一修正，讓 `data-source-stats.mjs` 能正確分類每個資料源的成功/失敗狀態。

## 關於「上櫃法人因子」的兩階段設計

T86 日報只涵蓋上市（TWSE）股票，上櫃（TPEx）沒有官方對應的一次性全市場端點。找過兩條路都走不通：`bsr.twse.com.tw` 分點查詢有驗證碼保護；券商看盤網站（例如 `fubon-ebrokerdj.fbs.com.tw`）疑似需要 JavaScript 動態渲染才能看到資料，且不是官方開放給程式查詢的資料源，不適合做自動化重複抓取。

改用 [FinMind](https://finmindtrade.com/)——一個正式的開源金融資料平台，有清楚的官方 REST API 文件，是設計給程式查詢用的。但 FinMind 的個股法人資料**一次只能查一支股票**，不像 T86 可以一次撈全市場，不可能對全部約 800 檔上櫃股票都查一次（會超過免費額度、也可能被擋）。因此採用兩階段流程：

1. 第一輪只用 T86（上市法人資料）跑一次 `screenWatchlists`，上櫃股票的法人因子暫時是中性值
2. 從第一輪結果裡抽出「進了觀察榜的上櫃股票代碼」（`getTpexCandidateCodes`，最多 20 檔）
3. 只對這些候選代碼查詢 FinMind（平行發送）
4. 合併 T86 map + FinMind map（兩者股票代碼不重疊，直接 union）
5. 第二輪用合併後的完整法人資料重新跑 `screenWatchlists`，這次的結果才是最終輸出

**需要設定的環境變數**：`FINMIND_TOKEN`（去 [finmindtrade.com](https://finmindtrade.com/) 免費註冊取得）。在 Netlify 後台 → Site configuration → Environment variables 新增。沒有設定也不會讓系統壞掉，只是查詢額度會比較低（無 token 300次/小時，有 token 600次/小時），且免費層對「近期資料」的存取範圍不完全確定（見下方已知限制）。

**首次真實部署結果（根因已找到並修正）**：第一次真實請求時，`dataSourceStatus.finmindTpexInstitutional` 回報「查詢 20 檔上櫃候選，成功 0 檔」，且 `debugInfo` 顯示查詢的股票代碼是像 `738755`、`738137` 這種 6 位數字——**這不是股票代碼，是權證代碼**。台股權證的代碼固定是 6 位數字，跟一般股票（4 位數字）／ETF（4~5 位數字）完全不同。TPEx 官方回傳的每日行情原始資料裡混雜了權證，而 `getTpexCandidateCodes` 抽出候選名單時沒有先過濾掉，導致 FinMind 查的是根本不存在的「股票」，當然查無資料。

**修正**：`normalize.mjs` 新增 `isWarrant`，依代碼位數（6 位數字）跟名稱特徵（含「購」／「售」加編號，例如「鈊象永豐63購01」）雙重判斷。`scan.mjs` 抓取 TWSE／TPEx 今日行情時都套用這個過濾（上市權證理論上也可能混在裡面，一併處理，不要只挑出問題的那一邊修），`fetch-daily-quotes.mjs` 這支除錯端點也同步加上 `warrantCount` 欄位方便確認過濾掉了幾檔。`screen.mjs` 額外新增 `twseCandidatesWithHistory`／`tpexCandidatesWithHistory` 診斷欄位，方便之後如果再遇到「上櫃候選是 0」，能立刻分辨是「上櫃股票根本沒進候選池」還是「排名不夠高」。

## 資料源穩定度統計工具

實際部署觀察一陣子後發現：`institutionalDataMissing` 這個標示做出來才意識到，法人買賣超（T86）資料**幾乎每天都抓失敗**，不是只有「上櫃股票沒有法人資料」這個原本知道的限制而已——這比預期的更嚴重，值得用真實數字確認，而不是憑印象判斷。

```text
https://你的站台.netlify.app/.netlify/functions/data-source-stats?days=20
```

回傳過去 N 個交易日（預設20天，上限60天），每一個資料源（`twse`／`tpex`／`institutional`／`taiex`／`finmindTpexInstitutional`／`dayTradeEligibility`／`historyArchive`／`relativeStrengthWindow`）實際的成功／失敗次數與失敗率，以及逐日明細（含原始錯誤訊息）。

判斷規則：`dataSourceStatus` 裡的訊息字串開頭是 `ok` 算成功、開頭是 `失敗` 算失敗，其他中性說明文字（例如「這輪沒有上櫃候選，不需要查詢」）算 `unknown`，不計入失敗率的分母——避免把「沒有必要做」誤判成「做了但失敗了」。

**注意**：`scan.mjs` 沒有維護「哪些日期有存過完整快照」的索引，這支工具用「過去 N 個交易日逐一嘗試讀取」的方式繞過（跟回填控制頁 `backfill-status.mjs` 同樣的做法），讀不到的日期會直接跳過，回應裡的 `daysWithSnapshot` 會告訴你實際找到幾天的資料可用。

## 前端 Dashboard

深色看盤終端機風格，貼近台灣交易者熟悉的看盤軟體語彙：密集資訊、等寬數字對齊、**紅漲綠跌**（符合台股慣例，跟美股相反，務必留意）。

簽名視覺元素是「因子解剖條」：每檔股票旁邊一條分段長條，用金／紅或綠／靛三色分別代表量能異常、跳空幅度、相對大盤強弱勢對總分的貢獻比例，讓「這檔股票為什麼上榜」一眼可見，而不是只丟一個總分數字。

字體：`Noto Serif TC`（標題，襯線中文，帶莊重感）+ `Noto Sans TC`（內文）+ `IBM Plex Mono`（所有數字，確保欄位對齊）。

**架構分層**：
- **CSS**：用 [Tailwind CSS v4](https://tailwindcss.com)（`@tailwindcss/vite` plugin，CSS-first 設定，不需要 `tailwind.config.js`）。分兩層：
  - `src/styles/theme.css`：只放設計 token，用 Tailwind 的 `@theme` 語法定義，這樣色彩／字體 token 會自動產生對應的工具類別（例如 `--color-surge` 自動可以用 `text-surge`／`bg-surge`），元件不用各自重寫顏色/字體的 CSS
  - `src/styles/base.css`：引入 `theme.css`，放全域基礎規則（body 預設樣式、focus 樣式）
  - 元件版面用 Tailwind 工具類別直接寫在 template 裡，真的沒有對應工具類別可以表達的（例如因子解剖條的動態寬度）才用 `:style` 或極少量 scoped CSS
- **元件複用**：`src/components/base/` 放會被多處引用的通用元件（`Badge.vue` 徽章、`StatItem.vue` 標籤+數值），`src/utils/format.js` 放共用的格式化函式（原本 `formatPercent`／`formatPrice`／`formatDateTime` 在兩個元件裡各寫一份，抽出來共用一份）

**如何在本機看畫面：**
```bash
npm install
npm run dev
```
打開瀏覽器到 `http://localhost:5173`。因為還沒接上真實的 Netlify Functions（除非你另外開一個視窗跑 `netlify dev`），畫面會自動改用 `src/data/sampleScanResult.json` 的範例資料，並在頂部顯示「範例資料」的提示條，不會誤導你以為是真實行情。

**驗證方式**：前端這層沒辦法像後端邏輯一樣寫單元測試（是視覺呈現，不是計算邏輯），改用 `npm run build` 確認整個 Vue + Tailwind 專案能正確編譯，並檢查編譯後的 CSS 確實包含 `@theme` 產生的工具類別（例如 `.text-surge`），確認 token 系統真的有生效，以及本機啟動 dev server 確認每個元件模組都能被正確載入，不會有匯入錯誤或編譯期錯誤。實際畫面好不好看，還是需要你自己打開瀏覽器看一眼——我這邊的環境沒有瀏覽器可以截圖給你確認。

## 篩選功能（成交量／股價／漲跌幅）

Dashboard 上方有可拖曳的篩選面板：
- 最低／最高股價使用雙把手滑桿，也可以一鍵選擇操作價格帶（含 500 元以上）；只有已選股價區間會以金色標示，千元以上股票固定排除
- 最小成交量以台股慣用的「張」設定為 100、500、1,000、5,000、10,000 張以上
- 最小漲跌幅度設定為 1%、3%、5%、7%、10%（取絕對值，多方看漲幅、空方看跌幅）
- 價格帶會顯示對應的「獲利參考 N 檔」：代表該價位需上跳 N 個正常股票報價檔，榜單也會換算約需上漲的元數；這是操作提示，不會改變後端排名或分數

「清除篩選」會重設使用者調整的股價／成交量／漲跌幅條件；**千元以上固定排除**仍然保留。500～999 元可使用「500 以上」篩選；因未指定該區間的獲利跳檔數，系統不會自行推測。

**設計決定：這是純前端的顯示篩選，不會重新觸發後端計算**。理由：
1. 分數的「相對強弱」「百分位排名」都是用全市場候選池算出來的，如果篩選會改變候選池，同一檔股票的分數會因為你調整篩選條件而飄移，容易搞混
2. 前端篩選可以即時調整，不用等 `scan` 重新跑一次（那是 10-30 秒等級的操作）

因為篩選是在前端做的，後端 `screen.mjs` 的候選池從原本的 Top 30 拉大到 **Top 100**（多方/空方各 100 檔），不然篩一篩可能剩沒幾檔可看。每檔股票的資料現在也包含原始成交量（`volume` 欄位，股數），供篩選使用。

篩選邏輯是純函式（`src/utils/filterWatchlist.js`），跟 Vue 元件分開，可以直接用 `node` 測試，不用架瀏覽器測試環境。

## 如何在本機測試邏輯

本專案需要 **Node.js 20.18.1 以上、23 以下**（版本已寫入 `.nvmrc` 與 `package.json`）。使用 nvm 時先執行 `nvm use`，再安裝依賴。

```bash
npm ci
npm run test                # 跑全部測試（目前 265 個案例；Node 20.18.1+）
npm run test:fetch          # 資料正規化（JSON 格式）
npm run test:history        # 歷史資料抓取邏輯（含日期去重）
npm run test:factors        # 因子計算公式
npm run test:screen         # 完整篩選流程整合測試
npm run test:institutional  # 三大法人買賣超資料解析
npm run test:storage        # Netlify Blobs 儲存層（用假的 store 物件測試）
npm run test:volume-archive # 歷史成交量的 Blobs 累積儲存層
npm run test:trading-day    # 交易日／週末判斷邏輯
npm run test:taiex          # 真實 TAIEX 指數抓取與解析
npm run test:finmind        # FinMind 上櫃法人資料抓取與解析
npm run test:backfill-pick  # backfill-history 挑選新交易日的核心邏輯
npm run test:backtest       # 基準回測報酬、成本與結果儲存
npm run test:backtest-history # 歷史回測窗口與游標解析
npm run test:integration    # 端對端整合測試（完整模擬 scan.mjs 真實執行流程）
npm run test:integration-backfill # backfill-history.mjs 的整合測試
npm run test:schema         # 前後端資料結構一致性檢查
npm run test:edge-cases     # 邊界案例（全部資料源失敗、TPEx 欄位對不上等）
npm run test:filter-watchlist # 前端篩選邏輯（成交量／股價／漲跌幅）
```

這些測試都只用寫死的樣本／假資料驗證邏輯對不對，不會真的連線抓資料，所以可以放心常常跑。

## 前端視覺回歸測試

用 [Playwright](https://playwright.dev/) 的截圖比對機制，抓前端疊代時不小心弄壞版面的問題（例如篩選面板改版擠壞、徽章顏色跑掉、手機版排版跑版），對應「前端 Dashboard 完全沒有自動化把關」這項已知限制。

跟上面 `npm run test` 那組單元測試不同，視覺測試**不包含**在 `npm run test` 裡（需要真的裝瀏覽器執行檔，環境需求不同、跑起來也慢很多），要另外執行：

```bash
# 第一次執行前，需要先裝 Playwright 用的瀏覽器執行檔（只需要做一次）
npx playwright install chromium

# 第一次執行：建立基準截圖（之後每次比對都是跟這次存的圖比較）
npm run test:visual:update

# 之後疊代前端時，用這個確認畫面有沒有跑掉
npm run test:visual

# 想用瀏覽器介面互動式檢視每一步截圖比對結果，可以用
npm run test:visual:ui
```

測試內容固定用 `sampleScanResult.json` 的假資料（`test/visual/dashboard.spec.js` 起 `vite preview` 的靜態伺服器，沒有 Netlify Functions，前端會自動退回範例資料），畫面內容穩定、不受今天股價影響，截圖比對才有意義。涵蓋：預設畫面、篩選面板互動後的畫面、單一觀察榜卡片的徽章特寫、手機版排版。

基準截圖（`test/visual/**/*-snapshots/`）需要進版控，這樣其他人 clone 下來執行 `npm run test:visual` 才有東西可以比對；`.gitignore` 已經排除掉執行過程的暫存產物（`test-results/`、`playwright-report/`），只有基準圖本身會進版控。

**已知限制**：這份程式碼是在一個網路白名單受限的容器環境裡寫的，沒辦法下載 Playwright 的瀏覽器執行檔（`cdn.playwright.dev` 不在允許清單），所以設定檔跟測試案例本身雖然已經寫好、邏輯確認沒問題，但**基準截圖還沒有真的產生過**，需要你在本機或 CI（例如 GitHub Actions，那邊網路沒有限制）執行一次 `npm run test:visual:update` 才會有基準圖可以比對。**第一次產生基準圖之後，務必人工打開 `test/visual/**/*-snapshots/` 裡的圖檔看過一次**，確認畫面真的長得對，而不是無條件相信它——截圖比對只能抓「跟基準圖不一樣」，沒辦法幫你判斷「基準圖本身有沒有問題」。

## 飆股賭場（/surge.html）

每天收盤後挑出可能飆起來的股票，直接給「可以追／優勢小／別追」結論，用在波段（幾天到幾週）。只用每日收盤資料；買賣規則是「隔天收盤買（鎖漲停買不到就放棄）、第 10 個交易日收盤賣、收盤跌 10% 停損」。頁面上的數字都是過去資料的推算，基準寫在頁面「數字的基準」區。

- 完整說明（條件、結論、買賣規則、數字基準、處置股、資料流程、Blob、API、回補、測試、決策紀錄）：[docs/surge/README.md](docs/surge/README.md)
- 設定：`config/surge.json`；計算：`netlify/functions/lib/surge/`；排程：`netlify/functions/nextday-surge.mjs`；API：`netlify/functions/surge-data.mjs`；回補：`scripts/surge-backfill.mjs`；前端：`src/surge/`

## 跟 stock_view 的整合

觀察榜裡每一檔股票的代碼／名稱現在是連到 [stock_view](https://github.com/haubar/stock_view)（另一個股市觀測站，看歷史K線、均線用）的外部連結，新分頁開啟，帶上 `?code=股票代碼` 參數，stock_view 那邊會自動帶入搜尋框並觸發查詢，不用使用者自己再手動輸入一次。

- 連結網址由 `src/config.js` 的 `STOCK_VIEW_BASE_URL` 集中設定，目前指向 `https://stock-vvv.netlify.app`
- stock_view 那邊對應的改動：`src/App.vue` 新增 `applyQueryParamStock()`，在頁面載入時讀取網址的 `code`（或 `stock`，保留給之後可能的相容性）參數，自動查詢
- 站群導覽（2026-12-30，2027-01-01 改膠囊樣式）：首頁、隔日沖、驗證中心、飆股賭場四頁頁首都有同一排導覽（`src/components/SiteNav.vue`，清單在 `src/config.js` 的 `SITE_LINKS`），最後一項「K 線圖表」連到 stock_view；stock_view 頁首也有同樣樣式、連回這四頁的導覽，從隔日沖卡片連過去時還有「回隔日沖卡片」

1. 把整個資料夾 push 到你的 GitHub repo
2. Netlify 新建站台，連接該 repo，Build command / Publish directory 會自動讀 `netlify.toml`
3. 部署完成後：
   - 瀏覽器打開 `https://你的站台.netlify.app/.netlify/functions/scan` 手動觸發一次完整流程（抓取→計算→存入 Blobs），會看到當次算出來的候選名單 JSON
   - 之後打開 `https://你的站台.netlify.app/.netlify/functions/latest` 可以快速讀到「最新一次」存起來的結果，不會重新抓資料，回應更快，前端 Dashboard 會呼叫這支
   - 也可以打開 `/.netlify/functions/fetch-daily-quotes` 只看今日行情抓取結果，方便除錯
   - 如需補回歷史策略績效，依「歷史回測回填」章節手動觸發 `/.netlify/functions/backfill-backtest`

## 已知限制

- **TPEx（上櫃）欄位驗證進度**：欄位名稱本身有猜對（沒有拋出「欄位對應失敗」的例外），但部署後發現一個資料品質問題——`tpex_mainboard_daily_close_quotes` 回傳的清單混雜了大量權證（Warrant），導致「4644 檔」這種遠高於真實上櫃股票數（約 800 檔）的異常結果。**根因已找到並修正**（見 PROGRESS.md 階段 32）：已加入 `isWarrant` 過濾（見 `normalize.mjs`，依代碼位數＋名稱關鍵字判斷），TWSE／TPEx 兩邊抓取都套用。過濾後的實際檔數仍待下一次部署確認是否落回合理範圍。
- **上櫃法人資料（FinMind）尚未經過真實請求驗證**：程式碼是照官方文件格式撰寫的，見上方「上櫃法人因子的兩階段設計」說明。只對「第一輪觀察榜裡的上櫃股票」查詢，不是全市場——如果一檔上櫃股票沒有進第一輪觀察榜的前段，它的法人因子會維持中性值，不會被 FinMind 補強。先前上櫃候選數量一直是 0，已排查出根因是「權證污染候選池」（見上一項、PROGRESS.md 階段 32），過濾修正後**尚待重新部署驗證**是否真的能查到有效的法人資料。
- **免費 API 無官方使用授權**：抓取頻率過高可能被限流，設計上以「盤後跑一次」為主，避免高頻呼叫。
- **部署前置需求**：`netlify/functions/` 頂層只放真正要部署的 Function 與 `lib/`；測試腳本集中在 `test/functions/`，不可放回 Function 目錄，以免被 Netlify 誤判成要部署的 Function。

## 新手教學

第一次使用這個工具？看 [USER_GUIDE.md](./USER_GUIDE.md)，會解說畫面怎麼看、四個因子分別在算什麼、分數怎麼加總出來的、資料多新鮮。

## 開發進度

詳細的分階段開發紀錄見 [PROGRESS.md](./PROGRESS.md)。

## QA 測試報告

以測試工程師角度做的完整功能與流程驗證，見 [TEST_REPORT.md](./TEST_REPORT.md)。

## 部署檢查清單

準備部署到 Netlify 時，照 [DEPLOY_CHECKLIST.md](./DEPLOY_CHECKLIST.md) 一步一步驗證，每一步都有「怎麼判斷成功/失敗」跟卡住了要回報什麼資訊。
