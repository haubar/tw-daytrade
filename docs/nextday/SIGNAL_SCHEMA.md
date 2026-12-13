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
  "flags": ["資料不足", "樣本不足", "補算", "注意股", "暫停先賣後買"],
  "trendTags": [],
  "fubonUrl": "https://fubon-ebrokerdj.fbs.com.tw/z/zc/zco/zco_1802.djhtm",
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
- 各分頁預設依 S1 `support − risk`、S2 `pressure − risk` 由高到低排序；`riskLevel=high` 一律排在最後並標紅。
- `position` 綜合大盤狀態與風險，取較保守者。
- `trendTags` 是 M4 的趨勢參考標籤，M2 先留空陣列。

## M2 實作補充（2026-12-14）

- SignalDay 另有：
  - `historical`：本機重建的歷史訊號為 true（`npm run nextday:score`）。
  - `filledAt`：22:45 補算的時間。
  - `excluded[]`：`{ code, name, reason }`，被排除的候選（T+1 處置、不在當沖名單）。
  - `replay`：`{ [branchId]: { rate, median, samples, missing, flags } }`。
  - `market.reasons[]`：大盤狀態的判斷理由。
  - `sectors[]`：多一個 `stocks`（該產業普通股檔數）；`count` 是該產業的候選檔數。
- Signal：
  - `entry` 在 `strategy=NONE` 時為 null；有值時另含 `skipIfOpenAbovePct`、`limitUpPrice`。
  - 只適用單一方向的風險因子會省略：做多沒有 `shortSqueeze`，放空沒有 `marketBearish`。
  - `position`：NONE → none；風險高 → none；做多且大盤偏空 → none；風險中、大盤中性或風險等級 null → half；其他 → full。
- Factor 可能有 `note`（例如「張數以金額 ÷ 收盤價估算」「主力排行沒有歷史資料」）。
- `index.dates[d].signals` 另有 `historical`。
