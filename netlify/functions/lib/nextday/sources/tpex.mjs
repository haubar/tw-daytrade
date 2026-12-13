// netlify/functions/lib/nextday/sources/tpex.mjs
//
// 櫃買中心（上櫃）可指定日期的盤後資料。欄位以 2026-12-11 實測為準。
// 單位：成交量與法人買賣為「股」，融資融券為「張」。

import { compactDate, fetchJson, num, round, slashDate, toIsoDate } from './http.mjs';
import { parseDayTradeTable } from './twse.mjs';

const BASE = 'https://www.tpex.org.tw/www/zh-tw';
const enc = (iso) => encodeURIComponent(slashDate(iso));

export const tpexUrls = {
  quotes: (iso) => `${BASE}/afterTrading/dailyQuotes?date=${enc(iso)}&response=json`,
  insti: (iso) => `${BASE}/insti/dailyTrade?type=Daily&sect=EW&date=${enc(iso)}&response=json`,
  margin: (iso) => `${BASE}/margin/balance?date=${enc(iso)}&response=json`,
  disposal: (fromIso, toIso) => `${BASE}/bulletin/disposal?startDate=${enc(fromIso)}&endDate=${enc(toIso)}&response=json`,
  companies: () => 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O',
  dayTrade: (iso) => `${BASE}/intraday/stat?type=Daily&date=${enc(iso)}&response=json`,
  attention: (iso) => `${BASE}/bulletin/attention?startDate=${enc(iso)}&endDate=${enc(iso)}&response=json`,
};

export class TpexNoDataError extends Error {
  constructor(message) {
    super(message);
    this.name = 'NoDataError';
  }
}

function firstTable(json, label, iso) {
  if (!json || String(json.stat).toLowerCase() !== 'ok') throw new TpexNoDataError(`${label} ${iso} 無資料：${json?.stat ?? '空回應'}`);
  if (json.date && iso && json.date !== compactDate(iso)) {
    throw new TpexNoDataError(`${label} 回應日期 ${json.date} 與要求 ${iso} 不同`);
  }
  const t = (json.tables || [])[0];
  if (!t || !Array.isArray(t.data)) throw new Error(`${label} 缺少資料表`);
  if (t.data.length === 0) throw new TpexNoDataError(`${label} ${iso} 資料表為空`);
  return t;
}

/** 上櫃股票行情。漲跌欄自帶正負號；「除權息」等文字視為無法計算漲跌。 */
export function parseQuotes(json, iso) {
  const t = firstTable(json, 'TPEx dailyQuotes', iso);
  const f = t.fields;
  const need = ['代號', '收盤', '漲跌', '開盤', '最高', '最低', '成交股數'];
  for (const n of need) if (!f.includes(n)) throw new Error(`TPEx dailyQuotes 缺欄位「${n}」`);
  const i = (n) => f.indexOf(n);
  return t.data.map((r) => {
    const close = num(r[i('收盤')]);
    const rawChange = String(r[i('漲跌')] ?? '').trim();
    const change = /^[+-]?\d/.test(rawChange) ? num(rawChange) : null;
    const prevClose = close !== null && change !== null ? round(close - change, 4) : null;
    return {
      code: String(r[i('代號')]).trim(),
      open: num(r[i('開盤')]),
      high: num(r[i('最高')]),
      low: num(r[i('最低')]),
      close,
      prevClose,
      changePct: prevClose ? round(((close - prevClose) / prevClose) * 100, 2) : null,
      volume: num(r[i('成交股數')]),
      value: f.includes('成交金額(元)') ? num(r[i('成交金額(元)')]) : null,
      note: change === null && rawChange ? rawChange : null,
    };
  });
}

/**
 * 三大法人（sect=EW）。欄位名稱重複，依位置取值（2026-12-11 實測，共 24 欄）：
 * 0 代號 1 名稱 | 2-4 外陸資(不含外資自營商) | 5-7 外資自營商 | 8-10 外資合計 | 11-13 投信
 * | 14-16 自營商(自行買賣) | 17-19 自營商(避險) | 20-22 自營商合計 | 23 三大法人合計
 */
export function parseInsti(json, iso) {
  const t = firstTable(json, 'TPEx insti', iso);
  if (t.fields.length !== 24) throw new Error(`TPEx insti 欄位數變動：${t.fields.length}`);
  const map = new Map();
  for (const r of t.data) {
    map.set(String(r[0]).trim(), {
      foreignNet: num(r[10]),
      trustNet: num(r[13]),
      dealerSelfNet: num(r[16]),
      dealerHedgeNet: num(r[19]),
    });
  }
  return map;
}

/** 上櫃融資融券餘額（單位：張）。 */
export function parseMargin(json, iso) {
  const t = firstTable(json, 'TPEx margin', iso);
  const f = t.fields;
  const i = (n) => {
    const k = f.indexOf(n);
    if (k < 0) throw new Error(`TPEx margin 缺欄位「${n}」`);
    return k;
  };
  const map = new Map();
  for (const r of t.data) {
    map.set(String(r[0]).trim(), {
      marginPrevBal: num(r[i('前資餘額(張)')]),
      marginBal: num(r[i('資餘額')]),
      shortPrevBal: num(r[i('前券餘額(張)')]),
      shortBal: num(r[i('券餘額')]),
    });
  }
  return map;
}

/** 上櫃處置有價證券（歷史區間）→ [{ code, from, to }] */
export function parseDisposal(json) {
  const t = (json?.tables || [])[0];
  if (!t || !Array.isArray(t.data)) return [];
  const iCode = t.fields.indexOf('證券代號');
  const iPeriod = t.fields.indexOf('處置起訖時間');
  return t.data
    .map((r) => {
      const [a, b] = String(r[iPeriod] ?? '').split(/[～~]/).map((s) => toIsoDate(s.trim()));
      return { code: String(r[iCode]).trim(), from: a, to: b };
    })
    .filter((x) => x.code && x.from && x.to);
}

/** 上櫃當沖統計（第二張表為個股）。格式與證交所 TWTB4U 相同。 */
export function parseDayTrade(json, iso) {
  if (!json || String(json.stat).toLowerCase() !== 'ok') throw new TpexNoDataError(`TPEx dayTrade ${iso} 無資料：${json?.stat ?? '空回應'}`);
  if (json.date && json.date !== compactDate(iso)) throw new TpexNoDataError(`TPEx dayTrade 回應日期 ${json.date} 與要求 ${iso} 不同`);
  const table = (json.tables || []).find((t) => (t.fields || [])[0] === '證券代號');
  if (!table || !Array.isArray(table.data) || table.data.length === 0) throw new TpexNoDataError(`TPEx dayTrade ${iso} 個股表為空`);
  return parseDayTradeTable(table);
}

/** 上櫃公布注意有價證券（單日）→ 代號陣列。 */
export function parseAttention(json) {
  const t = (json?.tables || [])[0];
  if (!t || !Array.isArray(t.data)) throw new Error('TPEx attention 缺少資料表');
  const i = t.fields.indexOf('證券代號');
  if (i < 0) throw new Error('TPEx attention 缺「證券代號」欄位');
  return [...new Set(t.data.map((r) => String(r[i]).trim()))];
}

/** 上櫃公司基本資料（普通股清單、產業別）。 */
export function parseCompanies(rows) {
  return (rows || []).map((r) => ({
    code: String(r.SecuritiesCompanyCode).trim(),
    name: String(r.CompanyAbbreviation ?? '').trim(),
    industryCode: String(r.SecuritiesIndustryCode ?? '').trim() || null,
    market: 'TPEx',
  }));
}

export async function fetchTpexDay(iso, opts) {
  const [quotes, insti, margin] = await Promise.allSettled([
    fetchJson(tpexUrls.quotes(iso), opts).then((j) => parseQuotes(j, iso)),
    fetchJson(tpexUrls.insti(iso), opts).then((j) => parseInsti(j, iso)),
    fetchJson(tpexUrls.margin(iso), opts).then((j) => parseMargin(j, iso)),
  ]);
  return { quotes, insti, margin };
}
