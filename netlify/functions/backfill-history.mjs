// netlify/functions/backfill-history.mjs
//
// 一次性手動補資料工具：把過去的交易日資料補進 volume-archive.mjs 的 Blobs 累積庫，
// 讓 scan.mjs 不用乾等好幾個交易日才能自然累積出足夠的歷史天數。
//
// 這支 function 刻意不加排程設定，只給你手動打開網址觸發一次用。
//
// 行為：
// - 跳過週六日（見 trading-day.mjs），只找交易日
// - 跳過已經存在 Blobs 累積庫裡的日期，不重複補——每次執行都是「往前多補幾天新的」，
//   而不是每次都補同樣的最近幾天（這樣連續按好幾次也不會有幫助）
// - 目標是補到 TARGET_NEW_DAYS 天「新的」交易日資料（跟 scan.mjs 的窗口天數一致，
//   見 volume-archive.mjs 的 DEFAULT_HISTORY_WINDOW_DAYS），如果候選日期裡有些已經補過、
//   有些抓取失敗，會自動往更早的日期找，直到湊滿目標天數或候選清單用完為止
// - **分批發送、每批 3 個請求**：實測發現一次平行發 15 個請求給 TWSE 全部都逾時
//   （AbortSignal timeout），研判是 TWSE 對同一來源的併發請求數有限制。改成一批只發 3 個，
//   湊滿 3 天新資料就提早停止，不需要的批次不會發出去，兼顧成功率跟速度
//
// 用法：部署後打開 https://你的站台.netlify.app/.netlify/functions/backfill-history，
// 之後如果想再往前多補幾天歷史，可以再打開一次，會自動接續往前補，不會補到重複的天。

import { fetchOneDay } from './lib/history.mjs';
import { getPastTradingDayCandidates, formatDateParam } from './lib/trading-day.mjs';
import { appendDailySnapshot, getArchivedDates, DEFAULT_HISTORY_WINDOW_DAYS } from './lib/volume-archive.mjs';
import { computeChangePercent, computeMarketChangeProxy } from './lib/factors.mjs';
import { getExchangeHolidaysForYears } from './lib/trading-calendar-cache.mjs';
import { rejectCrossSite } from './lib/origin-guard.mjs';

// 補資料的目標天數，跟 scan.mjs 實際使用的窗口天數保持一致（見 volume-archive.mjs 的
// DEFAULT_HISTORY_WINDOW_DAYS 說明：原本 3 天拉長到 5 天，降低單一天異常量能的干擾）。
const TARGET_NEW_DAYS = DEFAULT_HISTORY_WINDOW_DAYS;
// 候選交易日的搜尋範圍上限：目標天數變多了，候選範圍也一併拉大，避免因為跳過已存在的天數
// 或抓取失敗而湊不滿目標天數（原本 15，對應目標 3 天；現在目標 5 天，抓寬鬆一點的安全邊際）。
const MAX_CANDIDATE_ATTEMPTS = 20;
const BATCH_SIZE = 3; // 每批平行發送的請求數，避免一次發太多被 TWSE 擋下來

/**
 * 從一批「候選交易日的抓取結果」裡，依日期由近到遠的順序，挑出「還沒被存過」的新交易日，
 * 最多挑 targetCount 天。拆成獨立的純函式方便測試，不用每次都真的連網路。
 *
 * @param {Array<{actualDate: string|null, quotes: Array}>} fetchResults 依候選日期順序排列的抓取結果
 * @param {string[]} alreadyArchivedDates 已經存在 Blobs 累積庫裡的日期（或這次已經挑過的日期）
 * @param {number} targetCount 想要挑出幾天新的
 * @returns {Array<{date: string, quotes: Array}>}
 */
export function pickNewTradingDays(fetchResults, alreadyArchivedDates, targetCount) {
  const seen = new Set(alreadyArchivedDates);
  const picked = [];

  for (const result of fetchResults) {
    if (picked.length >= targetCount) break;
    if (!result || !result.actualDate) continue; // 抓取失敗或無法辨識日期，跳過
    if (seen.has(result.actualDate)) continue; // 已經存過（或這批結果裡重複），跳過，繼續往前找

    seen.add(result.actualDate);
    picked.push({ date: result.actualDate, quotes: result.quotes });
  }

  return picked;
}

/**
 * 把候選日期切成每批 BATCH_SIZE 個的陣列，方便分批處理。
 * @param {Array} items
 * @param {number} size
 * @returns {Array<Array>}
 */
export function chunk(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export default async (req) => {
  // 回補只接受本站頁面發出或自己在網址列打開（見 lib/origin-guard.mjs）
  const blocked = rejectCrossSite(req);
  if (blocked) return blocked;
  try {
    const archivedDates = await getArchivedDates();

    // dynamicHolidays 是 sync-trading-calendar.mjs 自動同步下來的官方休市日（見
    // trading-calendar-cache.mjs），補齊 P4「交易日曆自動化」原本記錄的已知限制——
    // 這支 function 過去只看 trading-day.mjs 的靜態表。往回抓歷史日期時可能跨年，
    // 所以抓「今年」跟「去年」兩個年度的資料（跟 scan.mjs 往前看時抓「今年」跟「明年」
    // 是對稱的邏輯，這裡因為是往回補歷史，方向相反）。讀取失敗優雅退回空集合，
    // 靜態表依然有效，不影響主流程。
    let dynamicHolidays = new Set();
    try {
      const now = new Date();
      dynamicHolidays = await getExchangeHolidaysForYears([now.getFullYear(), now.getFullYear() - 1]);
    } catch {
      // 讀取失敗就當作沒有自動同步的資料
    }

    const candidates = getPastTradingDayCandidates(new Date(), MAX_CANDIDATE_ATTEMPTS, dynamicHolidays);
    const batches = chunk(candidates, BATCH_SIZE);

    const debugInfo = [];
    const newDays = [];
    // seenDates 會隨著每批處理累積：一開始是已存的日期，之後每挑到一天新的就加進去，
    // 確保跨批次也不會挑到重複的天（例如 TWSE date 參數不可靠，兩批剛好都回傳同一天）。
    let seenDates = [...archivedDates];

    for (const batch of batches) {
      if (newDays.length >= TARGET_NEW_DAYS) break; // 已經湊滿，不用再發下一批請求

      const settled = await Promise.allSettled(batch.map((c) => fetchOneDay(c)));
      const batchResults = settled.map((s) => (s.status === 'fulfilled' ? s.value : null));

      batch.forEach((c, idx) => {
        const settledItem = settled[idx];
        debugInfo.push({
          candidateDateParam: formatDateParam(c),
          actualDate: batchResults[idx]?.actualDate ?? null,
          quoteCount: batchResults[idx]?.quotes?.length ?? 0,
          error: settledItem.status === 'rejected' ? settledItem.reason.message : null,
        });
      });

      const picked = pickNewTradingDays(batchResults, seenDates, TARGET_NEW_DAYS - newDays.length);
      newDays.push(...picked);
      seenDates = [...seenDates, ...picked.map((d) => d.date)];
    }

    if (newDays.length === 0) {
      return new Response(
        JSON.stringify(
          {
            message: '沒有新的交易日可以補——可能是候選範圍內的天數都已經存在累積庫裡了，或是這次請求都抓取失敗',
            alreadyArchivedDates: archivedDates,
            debugInfo,
          },
          null,
          2
        ),
        { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } }
      );
    }

    for (const { date, quotes } of newDays) {
      // 補歷史資料時，也一併補上每檔股票當天的漲跌幅、跟當天的大盤漲跌幅估計值，
      // 讓多日相對強弱因子（見 factors.mjs 的 computeMultiDayRelativeStrength）可以透過補資料
      // 加速暖機，不用像 scan.mjs 自然累積那樣要等好幾個交易日。這裡沒有真實 TAIEX 歷史指數
      // 可查（只有今天的即時 TAIEX，見 taiex.mjs），用 computeMarketChangeProxy 估計那天的大盤
      // 漲跌幅——跟 scan.mjs 在沒有真實 TAIEX 時的退回邏輯是同一套公式，維持一致性。
      const quotesWithChangePercent = quotes.map((q) => ({
        ...q,
        changePercent: computeChangePercent(q.change, q.close - q.change),
      }));
      const marketChangePercentEstimate = computeMarketChangeProxy(quotes);
      await appendDailySnapshot(date, quotesWithChangePercent, undefined, {
        marketChangePercent: marketChangePercentEstimate,
      });
    }

    return new Response(
      JSON.stringify(
        {
          message: `補資料完成，新增了 ${newDays.length} 天，scan.mjs 下次執行就能讀到這些歷史資料`,
          datesBackfilled: newDays.map((d) => d.date),
          stockCountPerDay: newDays.map((d) => ({ date: d.date, count: d.quotes.length })),
          alreadyArchivedBeforeThisRun: archivedDates,
          debugInfo,
        },
        null,
        2
      ),
      { headers: { 'content-type': 'application/json; charset=utf-8' } }
    );
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }
};
