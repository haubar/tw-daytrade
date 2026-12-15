import { fetchTwseQuotes, fetchTpexQuotes } from './fetch-daily-quotes.mjs';
import { searchQuotes } from './lib/stock-search.mjs';
import { errorResponse, jsonResponse } from './lib/http.mjs';
import { keys, nextdayStore } from './lib/nextday/store.mjs';

const QUOTE_CACHE_TTL_MS = 5 * 60 * 1000;
// 有來源失敗時只暫存 30 秒，下一次搜尋會再試（原本失敗也暫存 5 分鐘）
const PARTIAL_CACHE_TTL_MS = 30 * 1000;
let quoteCache = { expiresAt: 0, promise: null };

/**
 * 備援：隔日沖模組每天收集的全市場行情（最近一個交易日，上市＋上櫃普通股）。
 * 2026-12-16：Netlify 主機連櫃買 openapi 常逾時，搜尋會少掉所有上櫃股；改用這份補上。
 */
export async function loadNextdayQuotes(store = nextdayStore()) {
  const index = await store.get(keys.index, { type: 'json' });
  const date = Object.entries(index?.dates || {}).filter(([, v]) => v.tradingDay === true).map(([d]) => d).sort().at(-1);
  if (!date) return [];
  const stocks = (await store.get(keys.stocks(date), { type: 'json' })) || [];
  return stocks.map((s) => ({
    code: s.code, name: s.name, market: s.market, close: s.close,
    change: s.close != null && s.prevClose != null ? Math.round((s.close - s.prevClose) * 100) / 100 : null,
    volume: s.volume,
  }));
}

/** 合併即時來源與備援：即時來源失敗的市場，用備援資料補上。 */
export function mergeQuotes(live, fallback, failedMarkets) {
  const extra = fallback.filter((q) => failedMarkets.includes(q.market));
  return [...live, ...extra];
}

const loadMarketQuotes = () => {
  if (quoteCache.promise && quoteCache.expiresAt > Date.now()) return quoteCache.promise;

  const markets = ['TWSE', 'TPEx'];
  const promise = Promise.allSettled([fetchTwseQuotes(), fetchTpexQuotes()]).then(async (results) => {
    const live = results.filter((r) => r.status === 'fulfilled').flatMap((r) => r.value.normalized);
    const failed = markets.filter((_, i) => results[i].status === 'rejected');
    let errors = failed.map((m) => `${m === 'TWSE' ? '上市' : '上櫃'}：${results[markets.indexOf(m)].reason?.message || '資料來源讀取失敗'}`);
    let quotes = live;
    if (failed.length) {
      try {
        const fb = await loadNextdayQuotes();
        quotes = mergeQuotes(live, fb, failed);
        // 備援補到了就不顯示錯誤（使用者看到的是完整結果）
        const covered = failed.filter((m) => fb.some((q) => q.market === m));
        errors = errors.filter((_, k) => !covered.includes(failed[k]));
      } catch (e) {
        errors.push(`備援資料：${e?.message || e}`);
      }
      quoteCache.expiresAt = Date.now() + PARTIAL_CACHE_TTL_MS;
    }
    return { quotes, errors };
  });
  quoteCache = { expiresAt: Date.now() + QUOTE_CACHE_TTL_MS, promise };
  return promise;
};

export default async (req) => {
  const url = new URL(req.url);
  const query = String(url.searchParams.get('q') ?? '').trim();
  if (req.method !== 'GET') return jsonResponse({ error: '只支援 GET' }, 405);
  if (query.length < 1) return jsonResponse({ error: '請輸入股票名稱或代碼' }, 400);

  try {
    const { quotes, errors } = await loadMarketQuotes();

    return jsonResponse({
      query,
      items: searchQuotes(quotes, query),
      sourceErrors: errors,
    });
  } catch (error) {
    return errorResponse(error);
  }
};
