// netlify/functions/lib/market-quotes.mjs
//
// 上市＋上櫃行情（stock-search 搜尋與 shared-watchlist 加入時驗證共用）。
// 即時 openapi 失敗的市場用隔日沖收集的行情補上（2026-12-16）。

import { fetchTwseQuotes, fetchTpexQuotes } from '../fetch-daily-quotes.mjs';
import { keys, nextdayStore } from './nextday/store.mjs';
import { fetchJson } from './nextday/sources/http.mjs';
import { twseUrls } from './nextday/sources/twse.mjs';
import { tpexUrls } from './nextday/sources/tpex.mjs';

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

export const loadMarketQuotes = () => {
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

// ---------- 加入自選時確認股票存在（2026-12-16 克拉克：找不到就即時補查） ----------

/** 從證交所 MI_INDEX 原始回應找一檔（含 ETF）。 */
export function findInMiIndex(json, code) {
  for (const t of json?.tables || []) {
    const f = t.fields || [];
    const ci = f.indexOf('證券代號');
    const ni = f.indexOf('證券名稱');
    if (ci < 0 || ni < 0) continue;
    const row = (t.data || []).find((r) => String(r[ci]).trim() === code);
    if (row) return { code, name: String(row[ni]).trim(), market: 'TWSE' };
  }
  return null;
}

/** 從櫃買 dailyQuotes 原始回應找一檔（含 ETF）。 */
export function findInTpexQuotes(json, code) {
  for (const t of json?.tables || []) {
    const f = t.fields || [];
    const ci = f.indexOf('代號');
    const ni = f.indexOf('名稱');
    if (ci < 0 || ni < 0) continue;
    const row = (t.data || []).find((r) => String(r[ci]).trim() === code);
    if (row) return { code, name: String(row[ni]).trim(), market: 'TPEx' };
  }
  return null;
}

/** 單獨查一檔：證交所、櫃買當天完整行情同時查（各 timeoutMs），先找到的為準。 */
export async function lookupSingleQuote(code, date, { fetchImpl, timeoutMs = 5000 } = {}) {
  const opts = { fetchImpl, timeoutMs };
  const [twse, tpex] = await Promise.allSettled([
    fetchJson(twseUrls.miIndex(date), opts).then((j) => findInMiIndex(j, code)),
    fetchJson(tpexUrls.quotes(date), opts).then((j) => findInTpexQuotes(j, code)),
  ]);
  const hit = [twse, tpex].find((r) => r.status === 'fulfilled' && r.value)?.value ?? null;
  const failed = [twse, tpex].filter((r) => r.status === 'rejected').length;
  return { hit, allFailed: failed === 2 };
}

/**
 * 加入自選前確認股票：① 隔日沖收集的全市場行情（快、普通股）→ ② 找不到再即時單獨查證交所／櫃買（含 ETF）。
 * 不先等即時 openapi（逾時要 10 秒，會超過函式時限）。
 * @returns {{ quote: {code,name,market}|null, unavailable: boolean }}
 */
export async function verifyStock(code, { store = nextdayStore(), fetchImpl } = {}) {
  const c = String(code ?? '').trim().toUpperCase();
  if (!c) return { quote: null, unavailable: false };
  const index = await store.get(keys.index, { type: 'json' });
  const dates = Object.entries(index?.dates || {}).filter(([, v]) => v.tradingDay === true).map(([d]) => d).sort();
  const latest = dates.at(-1);
  if (latest) {
    const stocks = (await store.get(keys.stocks(latest), { type: 'json' })) || [];
    const s = stocks.find((x) => x.code === c);
    if (s) return { quote: { code: s.code, name: s.name, market: s.market }, unavailable: false };
    const r = await lookupSingleQuote(c, latest, { fetchImpl });
    return { quote: r.hit, unavailable: r.allFailed };
  }
  return { quote: null, unavailable: true };
}
