// netlify/functions/lib/monthly-revenue.mjs
//
// 月營收（2026-12-17 從 sss 收進來）。來源只用證交所／櫃買中心的免費官方 openapi：
//   上市：https://openapi.twse.com.tw/v1/opendata/t187ap05_L
//   上櫃：https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap05_O
// 兩份清單欄位相同，都是「最近一次公布的月營收」整份名單（每家公司一筆，金額單位仟元）。
//
// 資料原則（docs/DATA_PRINCIPLES.md）：
// - 抓不到、逾時、清單裡沒有這檔 → status 'unknown' 並寫原因，不可當成「營收是 0」或「沒有營收」。
// - 欄位是空的就回 null，不補 0。
// - 每筆都帶資料年月、官方出表日、來源與公式版本。

import { getStore } from '@netlify/blobs';
import { fetchJson, num } from './nextday/sources/http.mjs';

export const REVENUE_FORMULA_VERSION = 'revenue-official.v1';

export const REVENUE_SOURCES = {
  TWSE: { url: 'https://openapi.twse.com.tw/v1/opendata/t187ap05_L', label: '證交所 openapi t187ap05_L（上市月營收）' },
  TPEx: { url: 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap05_O', label: '櫃買中心 openapi mopsfin_t187ap05_O（上櫃月營收）' },
};

const CACHE_MS = 6 * 60 * 60 * 1000; // 月營收一個月才更新一次，同一台函式主機 6 小時內共用
const FAILED_CACHE_MS = 60 * 1000; // 失敗只記 1 分鐘，避免短時間重打，但很快會再試
const cache = new Map(); // market → { at, ok, rows, error, savedAt? }

// 備援（2026-12-17）：每次官方清單抓成功就存一份到 Blobs；官方讀不到（例如 Netlify 主機連櫃買常逾時）
// 時改用最近一次存下的清單。月營收一個月才更新一次，存下的清單通常就是最新的；畫面的來源會註明是備援。
export const REVENUE_STORE = 'monthly-revenue';
const blobKey = (market) => `latest-${market}`;
function defaultStore() {
  try {
    return getStore(REVENUE_STORE);
  } catch {
    return null; // 本機測試等沒有 Blobs 環境
  }
}

async function saveBackup(store, market, rows, now) {
  if (!store) return;
  try {
    await store.setJSON(blobKey(market), { savedAt: new Date(now).toISOString(), items: [...rows.values()] });
  } catch {
    // 存備援失敗不影響這次查詢
  }
}

async function loadBackup(store, market) {
  if (!store) return null;
  try {
    const data = await store.get(blobKey(market), { type: 'json' });
    if (!data || !Array.isArray(data.items) || !data.items.length) return null;
    return { rows: new Map(data.items.map((item) => [item.code, item])), savedAt: data.savedAt ?? null };
  } catch {
    return null;
  }
}

/** 民國年月 "11511" → "2026-11"；格式不對回 null。 */
export function parsePeriod(value) {
  const raw = String(value ?? '').replace(/[^0-9]/g, '');
  if (!/^\d{5}$/.test(raw)) return null;
  const month = Number(raw.slice(3, 5));
  if (month < 1 || month > 12) return null;
  return `${Number(raw.slice(0, 3)) + 1911}-${raw.slice(3, 5)}`;
}

/** 民國日期 "1151215" → "2026-12-15"；格式不對回 null。 */
export function parseRocDate(value) {
  const raw = String(value ?? '').replace(/[^0-9]/g, '');
  if (!/^\d{7}$/.test(raw)) return null;
  return `${Number(raw.slice(0, 3)) + 1911}-${raw.slice(3, 5)}-${raw.slice(5, 7)}`;
}

const pct = (v) => {
  const n = num(v);
  return n === null ? null : Math.round(n * 100) / 100;
};

/** 官方清單的一列 → 正規化資料。代號或年月缺就回 null（這列不可用）。 */
export function parseRevenueRow(row, market) {
  const code = String(row?.['公司代號'] ?? '').trim();
  const period = parsePeriod(row?.['資料年月']);
  if (!code || !period) return null;
  const note = String(row?.['備註'] ?? '').trim();
  return {
    code,
    name: String(row?.['公司名稱'] ?? '').trim() || null,
    market,
    period,
    publishedOn: parseRocDate(row?.['出表日期']),
    revenueK: num(row?.['營業收入-當月營收']),
    prevMonthRevenueK: num(row?.['營業收入-上月營收']),
    lastYearRevenueK: num(row?.['營業收入-去年當月營收']),
    momPct: pct(row?.['營業收入-上月比較增減(%)']),
    yoyPct: pct(row?.['營業收入-去年同月增減(%)']),
    ytdRevenueK: num(row?.['累計營業收入-當月累計營收']),
    ytdYoyPct: pct(row?.['累計營業收入-前期比較增減(%)']),
    note: note && note !== '-' ? note : null,
  };
}

/** 整份官方清單 → Map(code → 正規化資料)。不是陣列就丟錯（格式變了要看得到）。 */
export function parseRevenueList(rows, market) {
  if (!Array.isArray(rows)) throw new Error('月營收回應格式不是清單');
  const map = new Map();
  for (const row of rows) {
    const item = parseRevenueRow(row, market);
    if (item) map.set(item.code, item);
  }
  return map;
}

async function loadMarket(market, { fetchImpl, timeoutMs, now, store }) {
  const hit = cache.get(market);
  if (hit && now - hit.at < (hit.ok && !hit.savedAt ? CACHE_MS : FAILED_CACHE_MS)) return hit;
  let entry;
  try {
    const rows = parseRevenueList(await fetchJson(REVENUE_SOURCES[market].url, { fetchImpl, timeoutMs }), market);
    entry = { at: now, ok: true, rows };
    await saveBackup(store, market, rows, now);
  } catch (error) {
    const message = String(error?.message || error);
    const backup = await loadBackup(store, market);
    // 用備援時只快取 1 分鐘，讓官方恢復後很快換回即時清單
    entry = backup ? { at: now, ok: true, rows: backup.rows, savedAt: backup.savedAt, error: message } : { at: now, ok: false, error: message };
  }
  cache.set(market, entry);
  return entry;
}

const unknown = (code, reason, extra = {}) => ({
  status: 'unknown',
  code,
  reason,
  formulaVersion: REVENUE_FORMULA_VERSION,
  ...extra,
});

/**
 * 查一檔的最近月營收。永遠不丟錯：任何失敗都回 status 'unknown' 與原因。
 * @param {string} code
 * @param {'TWSE'|'TPEx'|null} market 已知市場先查那邊；找不到再查另一邊（自選清單的市場欄位預設上市，可能不準）
 */
export async function getMonthlyRevenue(code, market = null, { fetchImpl = fetch, timeoutMs = 5000, now = Date.now(), store = defaultStore() } = {}) {
  const markets = market === 'TPEx' ? ['TPEx', 'TWSE'] : ['TWSE', 'TPEx'];
  const failures = [];
  for (const m of markets) {
    const entry = await loadMarket(m, { fetchImpl, timeoutMs, now, store });
    if (!entry.ok) {
      failures.push(`${m === 'TWSE' ? '上市' : '上櫃'}清單讀取失敗（${entry.error}）`);
      continue;
    }
    const item = entry.rows.get(code);
    if (item) {
      return {
        status: 'ok',
        ...item,
        unit: '仟元',
        source: entry.savedAt
          ? `${REVENUE_SOURCES[m].label}；官方暫時讀不到，改用 ${String(entry.savedAt).slice(0, 10)} 存下的清單`
          : REVENUE_SOURCES[m].label,
        fromBackup: Boolean(entry.savedAt),
        formulaVersion: REVENUE_FORMULA_VERSION,
        unknowns: [
          item.revenueK === null ? '當月營收' : null,
          item.momPct === null ? '月增率' : null,
          item.yoyPct === null ? '年增率' : null,
        ].filter(Boolean),
      };
    }
  }
  if (failures.length) return unknown(code, `月營收暫時讀不到：${failures.join('；')}。這不代表沒有營收。`);
  return unknown(code, '官方最新月營收清單裡沒有這檔（可能還沒公布、是 ETF，或不是一般公司）。');
}

/** 測試用：清掉記憶體快取。 */
export function clearRevenueCache() {
  cache.clear();
}
