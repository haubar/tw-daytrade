# Netlify Blobs 資料結構說明

> 文件狀態：隨功能開發持續更新
>
> 更新日期：2026-09-11

本文件記錄本專案使用的 Netlify Blobs store、key、資料欄位與保存策略。所有日期字串使用 ISO 8601；前端顯示時再依使用者環境轉換。

## 1. Store 總覽

| Store | 用途 | 目前 key 形式 | 保存策略 |
| --- | --- | --- | --- |
| `scan-results` | 最新掃描結果與依日期的掃描備份 | `latest`、`by-date/YYYY-MM-DD` | 由現有掃描流程管理 |
| `backtest-results` | 歷史回測結果與索引 | `latest`、`by-signal-date/YYYY-MM-DD`、`index` | 由現有回測流程管理 |
| `volume-history` | 每日行情、成交量與相對強弱歷史 | 由 `volume-archive.mjs` 定義 | 依現有窗口清理 |
| `trading-calendar-cache` | 交易日曆快取 | 由 `trading-calendar-cache.mjs` 定義 | 依年份快取 |
| `shared-watchlist` | 所有使用者共用的自選股清單與操作紀錄 | `current` | 目前保留清單及最近 500 筆操作紀錄 |
| `institutional-history` | 每日法人買賣超歷史快照 | `snapshot:YYYY-MM-DD`、`index` | 最多保留 260 個交易日 |

後續新增法人歷史資料時，應在此表補上 store、key 規則與保存期限；不可只在程式碼中默默增加未記錄的 Blob store。

## 2. `shared-watchlist/current`

### 根物件

```js
{
  schemaVersion: 1,
  updatedAt: "2026-09-11T00:00:00.000Z",
  items: [],
  audit: []
}
```

| 欄位 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `schemaVersion` | number | 是 | 自選股資料結構版本，目前為 `1` |
| `updatedAt` | string / null | 是 | 最近一次成功寫入時間 |
| `items` | array | 是 | 目前共用自選股，依 `code` 去重並排序 |
| `audit` | array | 是 | 最近的加入／移除操作紀錄，最多 500 筆 |

### `items[]`

```js
{
  code: "2330",
  name: "台積電",
  market: "TWSE",
  addedAt: "2026-09-11T00:00:00.000Z",
  updatedAt: "2026-09-11T00:00:00.000Z",
  addCount: 1
}
```

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `code` | string | 4 至 6 碼股票代碼，唯一鍵 |
| `name` | string | 股票名稱；尚未解析時暫以代碼代替 |
| `market` | `TWSE` / `TPEx` | 市場，預設為 `TWSE` |
| `addedAt` | string / null | 第一次加入時間 |
| `updatedAt` | string / null | 最近一次加入或資料更新時間 |
| `addCount` | number | 被加入操作觸發的次數 |

### `audit[]`

加入紀錄：

```js
{
  action: "add",
  code: "2330",
  at: "2026-09-11T00:00:00.000Z"
}
```

移除紀錄：

```js
{
  action: "remove",
  code: "2330",
  name: "台積電",
  market: "TWSE",
  at: "2026-09-11T00:00:00.000Z"
}
```

目前沒有帳號，因此 audit 不記錄操作者身份。audit 的用途是保留變更歷史與提供日後復原依據，不是權限或稽核系統。

## 3. 共享自選股讀寫規則

- 所有使用者讀取同一份 `shared-watchlist/current`。
- 股票代碼是唯一鍵，重複加入不會產生重複項目，只增加 `addCount`。
- 所有人都可以加入與移除。
- 移除由前端先顯示會影響所有使用者的確認提示。
- API 寫入前會重新讀取目前清單並合併變更。
- Netlify Blobs 沒有在本資料層另外建立使用者鎖，因此極短時間內的並發寫入仍可能需要日後加入版本衝突偵測。
- 不把私人備註、私人標籤或私人排序寫入這份共用資料。

## 4. API 對應

| API | 方法 | Blob 操作 |
| --- | --- | --- |
| `/.netlify/functions/shared-watchlist` | `GET` | 讀取 `shared-watchlist/current` |
| 同上 | `POST` | 加入或更新 `items[]`，新增 `audit[]` 的 `add` |
| 同上 | `DELETE` | 移除 `items[]`，新增 `audit[]` 的 `remove` |

## 5. `institutional-history`

### `snapshot:YYYY-MM-DD`

```js
{
  schemaVersion: 1,
  date: "2026-09-11",
  generatedAt: "2026-09-11T06:10:00.000Z",
  coverage: {
    twse: 1600,
    tpex: 20,
    tpexIsCandidateOnly: true,
    twseDate: "2026-09-11",
    twseDateMismatch: false
  },
  records: [
    {
      code: "2330",
      name: "台積電",
      market: "TWSE",
      source: "TWSE-T86",
      netBuyShares: 123456,
      close: 1000
    }
  ]
}
```

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `schemaVersion` | number | 法人快照資料結構版本，目前為 `1` |
| `date` | string | 台灣交易日，格式 `YYYY-MM-DD` |
| `generatedAt` | string | 寫入 Blob 的時間 |
| `coverage` | object | 本次各來源實際涵蓋數量與限制 |
| `records` | array | 來源實際回傳的法人紀錄；缺資料不填 0 |

### `records[]`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `code` | string | 股票代碼，快照內唯一 |
| `name` | string / null | 當日行情可辨識時保存股票名稱 |
| `market` | `TWSE` / `TPEx` | 市場 |
| `source` | string | 例如 `TWSE-T86`、`FinMind` |
| `netBuyShares` | number | 三大法人買賣超股數，正數為買超、負數為賣超 |
| `close` | number / null | 當日收盤價，用於估算法人買賣超金額；缺資料不填 0 |

### `index`

`index` 是 `YYYY-MM-DD` 字串陣列，依日期新到舊排序，最多保留 260 個交易日。淘汰日期時會嘗試刪除對應的 `snapshot:YYYY-MM-DD`。

目前 TPEx 法人資料仍是現有掃描流程查到的候選股資料，因此 `coverage.tpexIsCandidateOnly` 會標示為 `true`；不能把它解讀成完整上櫃市場法人涵蓋。

## 5b. `nextday` store 的 `surge/`（飆股賭場）

| key | 寫入者 | 內容 |
|---|---|---|
| `surge/index.json` | `nextday-surge` 排程、`scripts/surge-backfill.mjs` | `{ dates: ["YYYY-MM-DD", ...], latest, updatedAt }` |
| `surge/day/{date}.json` | 同上 | 當天清單 `{ date, version, count, counts, picks[], computedAt }` |
| `surge/track.json` | 同上 | 最近 30 個訊號日的後續表現 `{ from, to, summary, rows[], updatedAt }` |

欄位與規則見 [docs/surge/README.md](surge/README.md)。只寫 `surge/` 底下，不改 nextday 其他資料。

## 6. 後續新增 Blob 資料時的要求

法人歷史資料已完成第一版歸檔。後續若再新增其他資料，必須在寫入程式與本文件同一個變更中補上：

- store 名稱
- 每日 snapshot key
- 日期索引 key
- 資料版本
- 欄位完整性規則
- 保存天數與清理策略
- 部分來源失敗時的表示方式
- 與個股／板塊 API 的讀取關係

## 7. 板塊分類檔

板塊分類目前不是 Blob，而是版本化的程式碼資料，位置為 `netlify/functions/lib/sector-classification.mjs`。

```js
{
  id: "semiconductor",
  name: "半導體",
  codes: ["2330", "2303", "2454"]
}
```

分類規則：

- 第一版只維護 12 個熱門板塊。
- 由專案維護者人工新增或修正。
- 一檔股票可以同時屬於多個板塊。
- 分類版本會隨資料結構一起回傳，避免日後無法判斷分類版本。
- 板塊間的法人金額不可直接相加，因為成分股可能重複。
