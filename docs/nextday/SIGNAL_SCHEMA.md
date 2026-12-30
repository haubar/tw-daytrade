# 訊號資料格式（M2）

清單頁與計分程式共用的 JSON 結構。改格式要同時更新本文件、PLAN §6、WORKLOG。

## 讀取端點

`GET /.netlify/functions/nextday-data?date=YYYY-MM-DD&type=signals` → `SignalDay`
（`type=market|stocks|branches|status` 已在 M1 提供。M2 會加上 `signals`。）

Blobs key：`day/{date}/signals.json`

- 日期索引 `GET nextday-data`（不帶 date）→ `{ dates: { "YYYY-MM-DD": { tradingDay, complete, missing, stocks, branchRows, updatedAt, signals } } }`
  - `signals`：`null` 表示還沒有訊號；有訊號時是 `{ computedAt, count, s1, s2, backfilled }`。
  - 選到沒有訊號的日期時，`type=signals` 回 404，畫面顯示「此日尚無訊號」（不要改用假資料）。
- 參數：`GET nextday-data?type=config` → `config/nextday.json` 全文。

## SignalDay

```json
{
  "date": "2026-12-10",
  "tradeDate": "2026-12-11",
  "configVersion": "2026-12-14.1",
  "computedAt": "2026-12-10T10:45:00.000Z",
  "market": {
    "state": "bearish | neutral | bullish",
    "flags": ["資料不足"],
    "taiexClose": 38930.1,
    "taiexChangePct": 0.79,
    "taiexMa20": 39424.29,
    "taiexVsMa20Pct": -1.25,
    "advancerRatio": 62.1,
    "advancers": 640,
    "decliners": 390,
    "limitUp": 12,
    "limitDown": 3
  },
  "sectors": [
    { "industry": "半導體", "count": 3, "avgChangePct": 2.1 }
  ],
  "signals": [Signal],
  "dataQuality": { "missingSources": [], "notes": [] }
}
```

## Signal

```json
{
  "code": "1802",
  "name": "台玻",
  "market": "TWSE | TPEx",
  "industry": "玻璃陶瓷",
  "hotSectors": ["航運"],
  "strategy": "S1 | S2 | NONE",
  "label": "偏多觀察 | 倒貨風險高 | 多空拉鋸 | 無優勢",
  "pressure": 62.5,
  "support": 55.0,
  "risk": 45.0,
  "riskLevel": "low | medium | high",
  "position": "full | half | none",
  "close": 70.9,
  "changePct": 9.86,
  "volumeLots": 242421,
  "factors": {
    "pressure": [Factor],
    "support": [Factor],
    "risk": [Factor]
  },
  "branches": [
    { "branchName": "凱基-台北", "netLots": 12000, "netAmtK": 830000, "replayRate": 0.72, "replaySamples": 41, "flags": [] }
  ],
  "entry": {
    "side": "long | short",
    "openRangePct": [-1, 3],
    "trigger": "前 5 分鐘守住開盤價，再過該段高點",
    "stopLoss": "跌破當日低點或虧 3%，先到者",
    "exit": "當天收盤前"
  },
  "flags": ["資料不足", "樣本不足", "補算", "更新", "注意股", "暫停先賣後買", "試行門檻", "只看放空"],
  "trendTags": [],
  "fubonUrl": "https://stockchannelnew.sinotrade.com.tw/z/zc/zco/zco_1802.djhtm",
  "backfilled": false
}
```

## Factor

```json
{ "key": "branchNetRatio", "label": "觀察分點淨買 ÷ 成交量", "value": 0.18, "display": "18.0%", "score": 27, "max": 30, "missing": false }
```

- `missing: true` 時 `score` 為 null，且不計入總分（以有資料的滿分換算）。
- `pressure`／`support`／`risk` 為 0–100，四捨五入到小數 1 位。

## 排序與顯示建議

- 策略分頁：S1（做多）、S2（放空）、其他（多空拉鋸、無優勢，預設收合）。
- 各分頁先依 `position` 排：全倉 → 半倉 → 不做（2026-12-17 起，系統建議要做的排最前面）；同一組內再依 S1 `support − risk`、S2 `pressure − risk` 由高到低排序；`riskLevel=high` 一律排在最後並標紅。
- `position` 綜合大盤狀態與風險，取較保守者。
- `trendTags` 是 M4 的趨勢參考標籤（見下方 M4 段）；沒有標籤時為空陣列。

## M2 實作補充（2026-12-14）

- SignalDay 另有：
  - `historical`：本機重建的歷史訊號為 true（`npm run nextday:score`）。
  - `filledAt`：22:45 補算的時間。
  - `excluded[]`：`{ code, name, reason }`，被排除的候選（T+1 處置、不在當沖名單）。
  - `replay`：`{ [branchId]: { rate, mean, median, samples, missing, supplemented, flags } }`。`rate` 依 config `pressure.replay.aggregate`（預設 mean）取平均或中位數；樣本不足時為 defaultRate。
  - `market.reasons[]`：大盤狀態的判斷理由。
  - `sectors[]`：多一個 `stocks`（該產業普通股檔數）；`count` 是該產業的候選檔數。
- Signal：
  - `entry` 在 `strategy=NONE` 時為 null；有值時另含 `skipIfOpenAbovePct`、`limitUpPrice`。
  - 只適用單一方向的風險因子會省略：做多沒有 `shortSqueeze`，放空沒有 `marketBearish`。
  - `position`：NONE → none；風險高 → none；做多且大盤偏空 → none；風險中、大盤中性或風險等級 null → half；其他 → full。
- Factor 可能有 `note`（例如「張數以金額 ÷ 收盤價估算」「主力排行沒有歷史資料」）。
- `index.dates[d].signals` 另有 `historical`。

## M3：結果與報表（2026-12-14）

### 讀取端點

- `GET nextday-data?date=T&type=outcomes` → `OutcomeDay`（T 為訊號日；T+1 收盤後才有）
- `GET nextday-data?type=report` → `Report`（全部訊號日彙總）
- `GET nextday-data?type=branchstats` → `BranchStat[]`（最新一個訊號日的回吐率，加上分點設定）
- 索引 `dates[T].outcomes`：`null` 或 `{ computedAt, count, entered }`

### OutcomeDay

```json
{
  "date": "2026-12-10", "tradeDate": "2026-12-11", "computedAt": "...", "costPct": 0.435, "approx": true,
  "outcomes": [Outcome],
  "control": [Outcome]
}
```

### Outcome

```json
{
  "code": "6285", "name": "啟碁", "strategy": "S1 | S2 | NONE | CONTROL", "label": "偏多觀察",
  "riskLevel": "low", "position": "half", "marketState": "neutral", "historical": true,
  "side": "long | short",
  "prevClose": 100, "open": 101, "high": 104, "low": 99.5, "close": 103,
  "gapPct": 1.0, "toHighPct": 2.97, "toLowPct": -1.49, "o2cPct": 1.98,
  "entered": true, "skipReason": null,
  "stopped": false, "exitPrice": 103, "grossPct": 1.98, "netPct": 1.55, "win": true,
  "flags": ["近似"]
}
```

- `toHighPct`、`toLowPct`、`o2cPct` 都以開盤價為基準。
- `entered=false` 時 `skipReason` 是「開盤不在進場區間」「開盤超過 +6%」「T+1 無行情」「非 S1／S2」之一，報酬欄位為 null。
- 放空的 `grossPct` 以（進場 − 出場）÷ 進場計算。
- NONE 的訊號也會記錄 T+1 價格，只是不算進場（用來看「多空拉鋸／無優勢」後來怎麼走）。

### Report

```json
{
  "generatedAt": "...", "configVersion": "...", "costPct": 0.435, "days": 28, "from": "2026-11-03", "to": "2026-12-10",
  "groups": {
    "strategy":    [GroupRow],
    "marketState": [GroupRow],
    "riskLevel":   [GroupRow],
    "position":    [GroupRow],
    "label":       [GroupRow],
    "control":     [GroupRow]
  },
  "monthly": {
    "S1_ACTIONABLE": [MonthRow],
    "CONTROL":       [MonthRow]
  },
  "recent": [Outcome & { "date": "..." }]
}
```

`MonthRow`（2026-12-25 新增，給驗證中心 `/validation.html` 畫逐月圖；只算進場的）：

```json
{ "month": "2026-11", "entered": 37, "wins": 18, "winRate": 48.65, "avgNetPct": 1.45, "medianNetPct": 0.2 }
```

### GroupRow

```json
{ "key": "S1", "segment": "all | live | historical", "count": 40, "entered": 25, "wins": 13,
  "winRate": 52.0, "avgNetPct": 0.31, "medianNetPct": 0.12, "maxLossPct": -3.44, "sumNetPct": 7.75, "sample": "不足" }
```

- 統計只算 `entered=true` 的結果。`winRate`、`avgNetPct`（期望值）、`medianNetPct`（中位數，2026-12-25 新增；舊報表沒有這個欄位）以 % 表示。
- `position`：S1／S2 依部位建議（full／half／none）分組。
- `control` 有三種 key：`CONTROL`（對照組）、`S1`（全部 S1）、`S1_ACTIONABLE`（只算部位 ≠ none，也就是系統建議要做的 S1）。2026-12-14 決定：比較成效時以 `S1_ACTIONABLE` 對 `CONTROL` 為主。
- Signal `flags` 的「試行門檻」：S2 的壓力在 `labels.s2PressureMin`～`pressureHigh` 之間（目前 50–69）。
- Signal `flags` 的「只看放空」（2026-12-25 起）：T 日漲幅在 `pool.s2MinChangePct`～`pool.minChangePct`（3%～6%）之間，只列 S2；這類股票算出來不是 S2 就不寫進 signals。
- `sample`：進場數 < 100 時為「不足」（PLAN §4：單一策略至少 100 筆），否則為 null。

### BranchStat

```json
{ "branchId": "9268", "brokerId": "9200", "name": "凱基-台北", "enabled": true, "asOf": "2026-12-11",
  "rate": 0.42, "median": 0.42, "samples": 120, "missing": 8, "supplemented": 300, "flags": [] }
```

## M4：趨勢參考標籤（2026-12-15）

### TrendTag

```json
{ "id": "S3 | S4 | S5a | S5b", "name": "投信認養", "direction": "bullish | weakening", "horizon": "5–20 日",
  "reasons": ["投信連買 3 日，合計占成交量 6.2%", "收盤在上揚的 20 日線上"], "flags": ["外資同買"] }
```

- `direction`：bullish 是偏多參考；weakening 是「轉弱」，代表過去 10 日內標過該偏多標籤，今天符合出場條件。
- `flags` 可能有：「外資同買」、「20 日待補」（S4 的 20 日集中度尚未抓取）、「停券與回補日請自行確認」，以及轉弱時的「YYYY-MM-DD 曾標○○」。
- 只顯示，不影響 strategy、position、進出場與命中率。
- `dataQuality.historyDays.trend`：讀到幾天精簡行情（需要 ≥25 天才算得出 S3 的 20 日線上揚）。

### 新的 Blobs

- `day/{d}/lite.json`：`{ fields: [close, high, low, volume, trustNet, foreignNet, marginBal, shortBal, changePct], rows: { code: [...] } }`。
- `day/{d}/part/zco20-{code}.json`：20 日集中度快取。
- `ref/trend-returns.json`：`{ 訊號日: { code: { name, tags: [{id,name,direction}], r5, r10, r20 } } }`，收盤對收盤 %，還沒到期的是 null。

### Report.trend

```json
[{ "key": "S3:bullish", "id": "S3", "name": "投信認養", "direction": "bullish", "count": 12,
   "r5": { "n": 10, "avg": 1.2, "median": 0.8 }, "r10": { "n": 6, "avg": 2.1, "median": 1.5 }, "r20": { "n": 0, "avg": null, "median": null } }]
```

- 只列報酬，不算勝率（PLAN §4）。`n` 是已經到期、有報酬的筆數。

## 2026-12-15：20:45 更新

- Signal 可能有 `updatedAt`（ISO 時間）與旗標「更新」：18:45 時標「資料不足」，在 20:45 或 22:45 資料補齊後重算。重算後若已齊全，不再帶「資料不足」。
- 「補算」仍代表 18:45 之後才出現的新候選股（`backfilled: true`）。
- SignalDay 的 `filledAt` 是最後一次補算的時間（20:45 或 22:45）。

## 自選股分析（2026-12-16）

`GET /.netlify/functions/watchlist-analysis?codes=2330,2603`（最多 30 檔）。資料日為最近一個已收集的交易日；同一資料日、同版訊號、設定與分析版本（`WATCH_VERSION`）的結果快取在 Blobs `watch/{date}/{code}.json`。

```js
{
  date, tradeDate,
  market: { state: 'bullish'|'neutral'|'bearish'|null, label, reasons: [string] },
  items: [{
    code, name, market: 'TWSE'|'TPEx', industry,
    found: true,                       // false 時只有 code 與 reason
    price: { close, changePct, open, high, low },
    volume: { lots, avg5Lots, ratio, label: '爆量'|'量增'|'正常'|'量縮'|null },   // ratio＝今天 ÷ 前 5 日平均
    trend: { ma5, ma20, above5, above20, ma20Rising, label, tone: 'good'|'bad'|'neutral' },
    chips: { foreign5Lots, trust5Lots, foreignStreak, trustStreak, marginChangeLots, margin5dPct, shortRatioPct },
                                       // streak：正＝連買天數、負＝連賣天數；單位張
    branches: [{ name, verb: '買'|'賣', label: '1,230 張／2.50 億' }],   // 觀察分點今天的進出（依金額排）
    nextday: { inList, strategy, label, position, riskScore, riskLevel, riskReasons: [string] },
                                       // 不在清單時用 scoreRisk（做多方向）即時算當沖風險
    trendTags: [TrendTag],             // 在清單沿用訊號；不在清單即時算（S4 需集中度，不會出現）
    warnings: [{ text, hint }],        // 注意股、處置股（T+1）、不能當沖、暫停先賣後買、千金股
    riskData: { attention, disposal },  // 2026-12-17：true／false＝已確認；null＝來源失敗、狀態未知（不是「沒有」）
    atrPlan: {                         // 2026-12-17 從 sss 收進來：ATR 參考停損停利，只是參考
      available, formulaVersion: 'atr14-1.5x-3x.v1', days: 14, stopMultiple: 1.5, targetMultiple: 3, priceBasis,
      atr14, atrPct, reference, stopLoss, takeProfit, riskPerShare, rewardPerShare, riskReward: 2, note,
      reason,                          // available=false 時：資料不足的原因（不給價格）
    },
    dataStatus: {                      // 2026-12-17：資料原則（docs/DATA_PRINCIPLES.md）
      asOf, analysisVersion: 'watch.v2', configVersion, priceBasis, historyDays,
      quality: 'complete'|'partial', unknowns: [string],   // 這次缺的資料
    },
    points: [{ topic: '趨勢'|'量能'|'籌碼'|'分點'|'當沖'|'警示', tone: 'good'|'bad'|'warn'|'info', text }],
    summary: { tone: 'good'|'bad'|'neutral', text },
    badges: [{ tone, text }],          // 最多 3 個：警示優先，再來隔日沖清單、權重高的好壞項目
  }]
}
```

判斷規則：月線（20 日）上且往上＝好（權重 2）、月線下＝壞（2）；5 日線上下（1）；外資／投信連買賣 ≥3 天（2）；爆量上漲／下跌（1）；融資今天與 5 日同方向且 5 日變動 ≥5%，搭配股價反向（1）；趨勢參考標籤偏多／轉弱（1）。好壞權重相差 ≥2 判偏強／偏弱，否則多空互見。

ATR 參考價不影響結論與標籤。注意／處置來源失敗時，在「警示」重點加一句「狀態未知（不代表沒有）」，但不放進標籤與結論。

### 自選股詳細資料的月營收（2026-12-17）

`GET /.netlify/functions/stock-detail?code=2330` 多一個 `monthlyRevenue`（`lib/monthly-revenue.mjs`）：

```js
// 有資料
{ status: 'ok', code, name, market, period: '2026-11', publishedOn: '2026-12-15',
  revenueK, prevMonthRevenueK, lastYearRevenueK, momPct, yoyPct, ytdRevenueK, ytdYoyPct, note,
  unit: '仟元', source, formulaVersion: 'revenue-official.v1', unknowns: [string] }
// 讀不到、逾時、清單裡沒有
{ status: 'unknown', code, reason, formulaVersion }
```

## 指定個股分數（type=scores）

`GET /.netlify/functions/nextday-data?date=YYYY-MM-DD&type=scores&codes=2330,2454`（最多 40 檔，只讀）。回傳陣列，每檔 `{ code, available, onList, computed, label, strategy, position, support, pressure, risk, riskLevel, flags }`；清單上的用原訊號，其他用同一套條件自選試算（`computed: true`，沒有 5 日籌碼集中度）。沒有資料的回 `{ code, available: false, reason }`。觀察分點頁的個股分點整理用這個顯示分數。
