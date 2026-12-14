// netlify/functions/lib/nextday/sources/twse.mjs
//
// 證交所（上市）可指定日期的盤後資料。欄位以 2026-12-11 實測為準，fixtures 在 test/nextday/fixtures/。
// 單位：成交量與法人買賣為「股」，融資融券為「張（交易單位）」。

import { compactDate, fetchJson, num, round, toIsoDate } from './http.mjs';

const BASE = 'https://www.twse.com.tw/rwd/zh';

export const twseUrls = {
  miIndex: (iso) => `${BASE}/afterTrading/MI_INDEX?date=${compactDate(iso)}&type=ALLBUT0999&response=json`,
  t86: (iso) => `${BASE}/fund/T86?date=${compactDate(iso)}&selectType=ALLBUT0999&response=json`,
  margin: (iso) => `${BASE}/marginTrading/MI_MARGN?date=${compactDate(iso)}&selectType=ALL&response=json`,
  punish: (fromIso, toIso) => `${BASE}/announcement/punish?startDate=${compactDate(fromIso)}&endDate=${compactDate(toIso)}&response=json`,
  fmtqik: (iso) => `${BASE}/afterTrading/FMTQIK?date=${compactDate(iso)}&response=json`,
  dayTrade: (iso) => `${BASE}/dayTrading/TWTB4U?date=${compactDate(iso)}&selectType=All&response=json`,
  notice: (iso) => `${BASE}/announcement/notice?startDate=${compactDate(iso)}&endDate=${compactDate(iso)}&response=json`,
  companies: () => 'https://openapi.twse.com.tw/v1/opendata/t187ap03_L',
};

/** 證交所查無資料（休市或尚未公布）時 stat 不是 OK。 */
export class NoDataError extends Error {
  constructor(message) {
    super(message);
    this.name = 'NoDataError';
  }
}

function assertOk(json, label, iso) {
  if (!json || String(json.stat).toUpperCase() !== 'OK') {
    throw new NoDataError(`${label} ${iso} 無資料：${json?.stat ?? '空回應'}`);
  }
  if (json.date && iso && json.date !== compactDate(iso)) {
    throw new NoDataError(`${label} 回應日期 ${json.date} 與要求 ${iso} 不同`);
  }
}

function findTable(json, predicate) {
  return (json.tables || []).find((t) => t && predicate(t.title || '', t.fields || [])) || null;
}

function signFromHtml(cell) {
  const text = String(cell ?? '').replace(/<[^>]*>/g, '').trim();
  if (text === '+') return 1;
  if (text === '-') return -1;
  if (text === 'X') return 'X';
  return 0;
}

/** "1,037(31)" → { count: 1037, limit: 31 } */
function parseCountWithLimit(cell) {
  const m = String(cell ?? '').replace(/,/g, '').match(/^(\d+)(?:\((\d+)\))?$/);
  return m ? { count: Number(m[1]), limit: m[2] !== undefined ? Number(m[2]) : null } : { count: null, limit: null };
}

/**
 * MI_INDEX（ALLBUT0999）：個股收盤行情、加權指數、漲跌家數。
 * @returns {{ date, quotes: Array, taiex: {close, changePct}|null, breadth: {...}|null }}
 */
export function parseMiIndex(json, iso) {
  assertOk(json, 'MI_INDEX', iso);
  const quoteTable = findTable(json, (title, fields) => fields[0] === '證券代號' && fields.includes('收盤價'));
  if (!quoteTable) throw new Error('MI_INDEX 找不到每日收盤行情表');
  const f = quoteTable.fields;
  const idx = (name) => f.indexOf(name);
  const iVol = idx('成交股數');
  const iVal = idx('成交金額');
  const iOpen = idx('開盤價');
  const iHigh = idx('最高價');
  const iLow = idx('最低價');
  const iClose = idx('收盤價');
  const iSign = idx('漲跌(+/-)');
  const iDiff = idx('漲跌價差');
  if ([iVol, iOpen, iHigh, iLow, iClose, iSign, iDiff].some((i) => i < 0)) {
    throw new Error(`MI_INDEX 欄位變動：${f.join(',')}`);
  }

  const quotes = quoteTable.data.map((r) => {
    const close = num(r[iClose]);
    const sign = signFromHtml(r[iSign]);
    const diff = num(r[iDiff]);
    let change = null;
    if (sign === 'X') change = null; // 除權息等，價差不可直接用
    else if (diff !== null) change = sign === 0 ? 0 : sign * diff;
    const prevClose = close !== null && change !== null ? round(close - change, 4) : null;
    return {
      code: String(r[0]).trim(),
      open: num(r[iOpen]),
      high: num(r[iHigh]),
      low: num(r[iLow]),
      close,
      prevClose,
      changePct: prevClose ? round(((close - prevClose) / prevClose) * 100, 2) : null,
      volume: num(r[iVol]),
      value: iVal >= 0 ? num(r[iVal]) : null,
      note: sign === 'X' ? 'X' : null,
    };
  });

  const indexTable = findTable(json, (title, fields) => fields[0] === '指數' && /價格指數\(臺灣證券交易所\)/.test(title));
  const taiexRow = indexTable?.data.find((r) => r[0] === '發行量加權股價指數');
  const taiex = taiexRow
    ? { close: num(taiexRow[1]), changePct: (() => {
        const v = num(taiexRow[4]);
        const s = signFromHtml(taiexRow[2]);
        return v === null ? null : s === -1 ? -Math.abs(v) : v;
      })() }
    : null;

  const breadthTable = findTable(json, (title, fields) => /漲跌證券數/.test(title) && fields.includes('股票'));
  let breadth = null;
  if (breadthTable) {
    const col = breadthTable.fields.indexOf('股票');
    const row = (prefix) => breadthTable.data.find((r) => String(r[0]).startsWith(prefix));
    const up = parseCountWithLimit(row('上漲')?.[col]);
    const down = parseCountWithLimit(row('下跌')?.[col]);
    breadth = {
      advancers: up.count,
      limitUp: up.limit,
      decliners: down.count,
      limitDown: down.limit,
      unchanged: num(row('持平')?.[col]),
    };
  }

  return { date: iso, quotes, taiex, breadth };
}

/** T86 三大法人（單位：股）。外資＝外陸資（不含外資自營商）＋外資自營商。 */
export function parseT86(json, iso) {
  assertOk(json, 'T86', iso);
  const f = json.fields || [];
  const i = (name) => {
    const k = f.indexOf(name);
    if (k < 0) throw new Error(`T86 缺欄位「${name}」`);
    return k;
  };
  const iForeign = i('外陸資買賣超股數(不含外資自營商)');
  const iForeignDealer = i('外資自營商買賣超股數');
  const iTrust = i('投信買賣超股數');
  const iSelf = i('自營商買賣超股數(自行買賣)');
  const iHedge = i('自營商買賣超股數(避險)');
  const map = new Map();
  for (const r of json.data || []) {
    const a = num(r[iForeign]);
    const b = num(r[iForeignDealer]);
    map.set(String(r[0]).trim(), {
      foreignNet: a === null && b === null ? null : (a ?? 0) + (b ?? 0),
      trustNet: num(r[iTrust]),
      dealerSelfNet: num(r[iSelf]),
      dealerHedgeNet: num(r[iHedge]),
    });
  }
  return map;
}

/** MI_MARGN 融資融券彙總（單位：張）。 */
export function parseMargin(json, iso) {
  assertOk(json, 'MI_MARGN', iso);
  const table = findTable(json, (title, fields) => fields[0] === '代號' && /融資融券彙總/.test(title));
  if (!table) throw new Error('MI_MARGN 找不到融資融券彙總表');
  // 欄位：代號,名稱,[融資]買進,賣出,現金償還,前日餘額,今日餘額,限額,[融券]買進,賣出,現券償還,前日餘額,今日餘額,限額,資券互抵,註記
  const map = new Map();
  for (const r of table.data) {
    map.set(String(r[0]).trim(), {
      marginPrevBal: num(r[5]),
      marginBal: num(r[6]),
      shortPrevBal: num(r[11]),
      shortBal: num(r[12]),
    });
  }
  return map;
}

/** FMTQIK 月成交資訊：每日加權指數收盤（回補 20 日線用）。 */
export function parseFmtqik(json) {
  if (String(json?.stat).toUpperCase() !== 'OK') return [];
  const f = json.fields || [];
  const iDate = f.indexOf('日期');
  const iIdx = f.indexOf('發行量加權股價指數');
  return (json.data || []).map((r) => ({ date: toIsoDate(r[iDate]), close: num(r[iIdx]) })).filter((x) => x.date && x.close !== null);
}

/** 處置股公告（歷史區間）→ [{ code, from, to }] */
export function parsePunish(json) {
  if (String(json?.stat).toUpperCase() !== 'OK') return [];
  const f = json.fields || [];
  const iCode = f.indexOf('證券代號');
  const iPeriod = f.indexOf('處置起迄時間');
  return (json.data || [])
    .map((r) => {
      const [a, b] = String(r[iPeriod] ?? '').split(/[～~]/).map((s) => toIsoDate(s.trim()));
      return { code: String(r[iCode]).trim(), from: a, to: b };
    })
    .filter((x) => x.code && x.from && x.to);
}

/**
 * 當日沖銷交易標的及成交量值（TWTB4U）。名單上的股票即當日可當沖；
 * 「暫停現股賣出後現款買進當沖註記」為 Y 表示不能先賣後買。
 * @returns {Object<string,{dayTradeShares:number|null, suspendShortFirst:boolean}>}
 */
export function parseDayTrade(json, iso) {
  assertOk(json, 'TWTB4U', iso);
  const table = findTable(json, (title, fields) => fields[0] === '證券代號' && fields.includes('當日沖銷交易成交股數'));
  if (!table) throw new Error('TWTB4U 找不到個股當沖表');
  return parseDayTradeTable(table);
}

export function parseDayTradeTable(table) {
  const f = table.fields;
  const iFlag = f.findIndex((x) => /暫停現股賣出後現款買進/.test(x));
  const iShares = f.indexOf('當日沖銷交易成交股數');
  if (iFlag < 0 || iShares < 0) throw new Error(`當沖表欄位變動：${f.join(',')}`);
  const out = {};
  for (const r of table.data) {
    out[String(r[0]).trim()] = { dayTradeShares: num(r[iShares]), suspendShortFirst: String(r[iFlag] ?? '').trim().toUpperCase() === 'Y' };
  }
  return out;
}

/** 公布注意有價證券（單日）→ 代號陣列。 */
export function parseNotice(json) {
  if (String(json?.stat).toUpperCase() !== 'OK') throw new NoDataError(`notice 無資料：${json?.stat ?? '空回應'}`);
  const i = (json.fields || []).indexOf('證券代號');
  if (i < 0) throw new Error('notice 缺「證券代號」欄位');
  return [...new Set((json.data || []).map((r) => String(r[i]).trim()))];
}

/** 上市公司基本資料（普通股清單、產業別）。 */
export function parseCompanies(rows) {
  return (rows || []).map((r) => ({
    code: String(r['公司代號']).trim(),
    name: String(r['公司簡稱'] ?? '').trim(),
    industryCode: String(r['產業別'] ?? '').trim() || null,
    market: 'TWSE',
  }));
}

export async function fetchTwseDay(iso, opts) {
  const [mi, t86, margin] = await Promise.allSettled([
    fetchJson(twseUrls.miIndex(iso), opts).then((j) => parseMiIndex(j, iso)),
    fetchJson(twseUrls.t86(iso), opts).then((j) => parseT86(j, iso)),
    fetchJson(twseUrls.margin(iso), opts).then((j) => parseMargin(j, iso)),
  ]);
  return { mi, t86, margin };
}
