// netlify/functions/lib/nextday/sources/fubon.mjs
//
// 富邦 e-Broker（fubon-ebrokerdj.fbs.com.tw）分點明細頁的抓取與解析。
// M0 可行性測試版本：只處理 zgb0（分點明細，買超／賣超各約 50 檔）。
//
// 頁面特性（2026-12-13 實測，fixtures 在 test/nextday/fixtures/）：
// - 編碼 Big5，需以 TextDecoder('big5') 解碼原始位元組。
// - ETF 列：<a href="javascript:Link2Stk('00712');">00712復華富時不動產</a>
// - 一般股票列：名稱由腳本輸出 GenLink2stk('AS1802','台玻')，文字抽取時是空白，需解析原始 HTML。
// - 數字欄位缺漏或無法解析的列不補 0，放進 malformed。
// - 單位：c=E 張數；c=B 金額（仟元）。
// - 日期：d=1 近一日；e=YYYY-M-D&f=YYYY-M-D 指定區間（實測可回補到 2025 年）。

// 主要來源是富邦。這套頁面是 MoneyDJ 提供給各家券商的同一份內容；2026-12-30 富邦整站回 HTTP 410 時，
// 實測下列券商的同款頁面內容、格式與富邦完全相同，當備用：富邦抓不到才依序改抓。
export const FUBON_HOSTS = [
  'https://fubon-ebrokerdj.fbs.com.tw',
  'https://stockchannelnew.sinotrade.com.tw',
  'https://concords.moneydj.com',
  'https://kgieworld.moneydj.com',
  'https://newjust.masterlink.com.tw',
  'https://djinfo.cathaysec.com.tw', // 2026-12-30 比對時偶爾抓不到，排最後
];
/** 站台白話名稱（畫面上標「用了備用站」時用）。 */
export const DJ_HOST_NAMES = {
  'https://fubon-ebrokerdj.fbs.com.tw': '富邦',
  'https://stockchannelnew.sinotrade.com.tw': '永豐金',
  'https://concords.moneydj.com': '康和',
  'https://kgieworld.moneydj.com': '凱基',
  'https://newjust.masterlink.com.tw': '元富',
  'https://djinfo.cathaysec.com.tw': '國泰',
};
/** 組網址用的主要站（富邦）；實際抓取時 djFetch 會在失敗時換備用站。 */
export const FUBON_HOST = FUBON_HOSTS[0];

// 上一次成功的站，之後的請求先試它（同一次函式執行內有效；下一次執行又從富邦開始）
let preferredHost = FUBON_HOST;
// 最近一次成功的站，以及上次 takeBackupHosts() 之後用過的備用站（記錄「這份資料從哪一站來」）
let lastHost = null;
const usedBackups = new Set();

/** 最近一次成功抓取的站（例如 https://fubon-ebrokerdj.fbs.com.tw）。 */
export function lastDjHost() { return lastHost; }
/** 取出並清空：上次呼叫之後成功用過的備用站（不含富邦）。 */
export function takeBackupHosts() { const out = [...usedBackups]; usedBackups.clear(); return out; }

/**
 * 抓 MoneyDJ 頁面：網址用 FUBON_HOST（富邦）組，失敗（HTTP 非 2xx 或連線錯誤）就依序換備用站重試。
 * 逾時不在同一次請求內換站（連試好幾個站會超過排程函式的 30 秒上限），但下一次請求會從下一個站開始。
 */
export async function djFetch(url, { fetchImpl = fetch, timeoutMs }) {
  const path = url.startsWith(FUBON_HOST) ? url.slice(FUBON_HOST.length) : null;
  if (path == null) return fetchImpl(url, djInit(timeoutMs));
  const order = [preferredHost, ...FUBON_HOSTS.filter((h) => h !== preferredHost)];
  let last;
  for (const host of order) {
    try {
      const res = await fetchImpl(host + path, djInit(timeoutMs));
      if (res.ok) {
        preferredHost = host;
        lastHost = host;
        if (host !== FUBON_HOST) usedBackups.add(host);
        return res;
      }
      last = res;
    } catch (e) {
      if (e?.name === 'TimeoutError' || e?.name === 'AbortError') {
        // 這個站卡住：下一次請求改從下一個站開始，避免一直卡在同一個慢的站
        preferredHost = FUBON_HOSTS[(FUBON_HOSTS.indexOf(host) + 1) % FUBON_HOSTS.length];
        throw e;
      }
      last = e;
    }
  }
  if (last instanceof Error) throw last;
  return last;
}

function djInit(timeoutMs) {
  return {
    headers: { 'User-Agent': 'Mozilla/5.0 (personal research; low frequency)' },
    signal: AbortSignal.timeout(timeoutMs),
  };
}

/** 測試用：把偏好站重設回第一個。 */
export function resetDjHost() { preferredHost = FUBON_HOST; lastHost = null; usedBackups.clear(); }

/**
 * 組分點明細網址。分點代號原樣放入（可能是 9268 或 0037003700390063 這種 hex 形式）。
 * @param {{a:string,b:string,unit?:'E'|'B',date?:string}} p date 為 YYYY-MM-DD；省略則取近一日
 */
export function buildBranchUrl({ a, b, unit = 'E', date }) {
  const base = `${FUBON_HOST}/z/zg/zgb/zgb0.djhtm?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}&c=${unit}`;
  if (!date) return `${base}&d=1`;
  const [y, m, d] = date.split('-').map((s) => Number(s));
  const ymd = `${y}-${m}-${d}`;
  return `${base}&e=${ymd}&f=${ymd}`;
}

export function decodeBig5(buffer) {
  return new TextDecoder('big5').decode(buffer);
}

function toNumber(text) {
  const cleaned = String(text).replace(/,/g, '').trim();
  if (cleaned === '' || cleaned === '-') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseRows(sectionHtml) {
  const rows = [];
  const malformed = [];
  const trs = sectionHtml.split(/<tr[^>]*>/i).slice(1);
  for (const tr of trs) {
    let code = null;
    let name = null;
    const gen = tr.match(/GenLink2stk\('([^']*)','([^']*)'\)/);
    const link = tr.match(/Link2Stk\('([^']*)'\);?"?>([^<]*)</);
    if (gen) {
      code = gen[1].replace(/^AS/, '');
      name = gen[2].trim();
    } else if (link) {
      code = link[1];
      name = link[2].trim().replace(new RegExp(`^${code}`), '').trim();
    } else {
      continue; // 表頭等非資料列
    }
    const nums = [...tr.matchAll(/<td class="t3n1"[^>]*>([^<]*)<\/td>/gi)].map((m) => toNumber(m[1]));
    if (nums.length !== 3 || nums.some((n) => n === null)) {
      malformed.push({ code, name });
      continue;
    }
    const [buy, sell, net] = nums;
    rows.push({ code, name, buy, sell, net });
  }
  return { rows, malformed };
}

/**
 * 解析分點明細頁 HTML（已解碼為字串）。
 * @returns {{dataDate:string|null, unit:'lots'|'kNTD'|null, brokerId:string|null, branchId:string|null,
 *   buy:Array, sell:Array, malformed:Array}}
 */
export function parseBranchPage(html) {
  const dateMatch = html.match(/資料日期：(\d{4})(\d{2})(\d{2})/);
  const dataDate = dateMatch ? `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}` : null;
  const unitMatch = html.match(/單位：(張數|仟元)/);
  const unit = unitMatch ? (unitMatch[1] === '張數' ? 'lots' : 'kNTD') : null;
  const combo = html.match(/GenFundCorpCombo\('([^']*)','([^']*)'/);

  const sellHeaderIdx = html.search(/colspan="4">賣超</);
  const buyHeaderIdx = html.search(/colspan="4">買超</);
  const buyPart = buyHeaderIdx >= 0 ? html.slice(buyHeaderIdx, sellHeaderIdx >= 0 ? sellHeaderIdx : undefined) : '';
  const sellPart = sellHeaderIdx >= 0 ? html.slice(sellHeaderIdx) : '';
  const buy = parseRows(buyPart);
  const sell = parseRows(sellPart);

  return {
    dataDate,
    unit,
    brokerId: combo ? combo[1] : null,
    branchId: combo ? combo[2] : null,
    buy: buy.rows,
    sell: sell.rows,
    malformed: [...buy.malformed.map((r) => ({ ...r, side: 'buy' })), ...sell.malformed.map((r) => ({ ...r, side: 'sell' }))],
  };
}

/** 抓取並解析一個分點一日的明細。失敗時丟錯，由呼叫端決定是否繼續其他分點。 */
export async function fetchBranchDaily({ a, b, unit = 'E', date }, { fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  const url = buildBranchUrl({ a, b, unit, date });
  const res = await djFetch(url, { fetchImpl, timeoutMs });
  if (!res.ok) throw new Error(`fubon zgb0 HTTP ${res.status} (${url})`);
  const html = decodeBig5(new Uint8Array(await res.arrayBuffer()));
  return { url, html, ...parseBranchPage(html) };
}

/**
 * 合併同一分點同一天的張數頁（E）與金額頁（B）。
 * 兩頁各自依張數／金額排前 50，名單可能不同；只出現在其中一頁的欄位記 null，不補 0。
 * @returns {Array<{code,name,side,buyLots,sellLots,netLots,buyAmtK,sellAmtK,netAmtK}>}
 */
export function mergeBranchUnits(lotsPage, amountPage) {
  const byCode = new Map();
  const put = (rows, side, kind) => {
    for (const r of rows || []) {
      const key = `${side}:${r.code}`;
      const row = byCode.get(key) ?? {
        code: r.code, name: r.name, side,
        buyLots: null, sellLots: null, netLots: null,
        buyAmtK: null, sellAmtK: null, netAmtK: null,
      };
      if (kind === 'lots') Object.assign(row, { buyLots: r.buy, sellLots: r.sell, netLots: r.net });
      else Object.assign(row, { buyAmtK: r.buy, sellAmtK: r.sell, netAmtK: r.net });
      byCode.set(key, row);
    }
  };
  put(lotsPage?.buy, 'buy', 'lots');
  put(lotsPage?.sell, 'sell', 'lots');
  put(amountPage?.buy, 'buy', 'amount');
  put(amountPage?.sell, 'sell', 'amount');
  return [...byCode.values()];
}

/**
 * 抓一個分點某日的張數頁與金額頁並合併；資料日期與要求日期不符（未更新或休市）就丟錯。
 */
export async function fetchBranchDay(branch, date, opts = {}) {
  const lots = await fetchBranchDaily({ a: branch.a, b: branch.b, unit: 'E', date }, opts);
  if (opts.pauseMs) await new Promise((r) => setTimeout(r, opts.pauseMs));
  const amount = await fetchBranchDaily({ a: branch.a, b: branch.b, unit: 'B', date }, opts);
  for (const p of [lots, amount]) {
    if (p.dataDate !== date) throw new Error(`富邦 ${branch.name} 資料日期 ${p.dataDate} 與要求 ${date} 不同`);
    if (p.branchId !== branch.b) throw new Error(`富邦回應分點 ${p.branchId} 與要求 ${branch.b} 不同`);
  }
  return {
    rows: mergeBranchUnits(lots, amount),
    malformed: [...lots.malformed, ...amount.malformed],
    raw: { E: lots.html, B: amount.html },
  };
}

/** 主力買賣超一日排行（上市 B=0、上櫃 B=1）。只有當天資料，沒有日期參數。 */
export const mainForceRankUrl = (market) => `${FUBON_HOST}/z/zg/zgk.djhtm?A=F&B=${market === 'TPEx' ? 1 : 0}&C=1`;

/**
 * 解析主力買賣超排行。頁面只有「月/日」，由呼叫端提供年份比對。
 * @returns {{ monthDay: string|null, buy: Array<{rank,code,netLots}>, sell: Array<{rank,code,netLots}> }}
 */
export function parseMainForceRank(html) {
  const md = html.match(/日期：(\d{1,2})\/(\d{1,2})/);
  const monthDay = md ? `${md[1].padStart(2, '0')}-${md[2].padStart(2, '0')}` : null;
  const buy = [];
  const sell = [];
  for (const tr of html.split(/<tr[^>]*>/i).slice(1)) {
    const cells = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    if (cells.length < 10) continue;
    const pick = (offset, list) => {
      const code = cells[offset + 1].match(/Link2Stk\('([^']*)'\)/)?.[1];
      const rank = Number(cells[offset].replace(/<[^>]*>/g, '').trim());
      const net = Number(cells[offset + 2].replace(/<[^>]*>|,/g, '').trim());
      if (code && Number.isFinite(rank) && Number.isFinite(net)) list.push({ rank, code, netLots: net });
    };
    pick(0, buy);
    pick(5, sell);
  }
  return { monthDay, buy, sell };
}

export async function fetchMainForceRank(market, date, { fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  const res = await djFetch(mainForceRankUrl(market), { fetchImpl, timeoutMs });
  if (!res.ok) throw new Error(`fubon zgk HTTP ${res.status}`);
  const parsed = parseMainForceRank(decodeBig5(new Uint8Array(await res.arrayBuffer())));
  if (parsed.monthDay !== date.slice(5)) throw new Error(`主力排行日期 ${parsed.monthDay} 與要求 ${date} 不同`);
  if (parsed.buy.length === 0) throw new Error('主力排行解析不到任何列');
  return parsed;
}

/** 個股主力進出（前 15 大買超／賣超分點），可指定區間。 */
export function buildZcoUrl(code, fromIso, toIso) {
  const f = (iso) => iso.split('-').map(Number).join('-');
  return `${FUBON_HOST}/z/zc/zco/zco.djhtm?a=${encodeURIComponent(code)}&e=${f(fromIso)}&f=${f(toIso)}`;
}

/**
 * 解析 zco 頁的「合計買超張數」「合計賣超張數」與最後更新日。
 * @returns {{ lastDate: string|null, buyLots: number|null, sellLots: number|null }}
 */
export function parseZcoTotals(html) {
  const text = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]*>/g, '|').replace(/\s+/g, '');
  const d = text.match(/最後更新日：(\d{4})\/(\d{2})\/(\d{2})/);
  const b = text.match(/合計買超張數\|+([\d,]+)/);
  const s = text.match(/合計賣超張數\|+([\d,]+)/);
  const n = (m) => (m ? Number(m[1].replace(/,/g, '')) : null);
  return { lastDate: d ? `${d[1]}-${d[2]}-${d[3]}` : null, buyLots: n(b), sellLots: n(s) };
}

export async function fetchZcoTotals(code, fromIso, toIso, { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const res = await djFetch(buildZcoUrl(code, fromIso, toIso), { fetchImpl, timeoutMs });
  if (!res.ok) throw new Error(`fubon zco HTTP ${res.status}`);
  const r = parseZcoTotals(decodeBig5(new Uint8Array(await res.arrayBuffer())));
  if (r.lastDate !== toIso) throw new Error(`zco ${code} 最後更新日 ${r.lastDate} 與要求 ${toIso} 不同`);
  if (r.buyLots === null || r.sellLots === null) throw new Error(`zco ${code} 解析不到合計張數`);
  return r;
}

/** 單一分點對單一個股的逐日進出（zco0），D／E 指定區間。 */
export function buildZco0Url({ code, a, b, from, to }) {
  const f = (iso) => iso.split('-').map(Number).join('-');
  return `${FUBON_HOST}/z/zc/zco/zco0/zco0.djhtm?A=${encodeURIComponent(code)}&BHID=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}&C=1&D=${f(from)}&E=${f(to)}&ver=V3`;
}

/** @returns {Array<{date:string, buyLots:number, sellLots:number, netLots:number}>} */
export function parseZco0(html) {
  const text = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]*>/g, '|').replace(/\s+/g, '').replace(/\|+/g, '|');
  const rows = [];
  const re = /\|(\d{4})\/(\d{2})\/(\d{2})\|(-?[\d,]+)\|(-?[\d,]+)\|(-?[\d,]+)\|(-?[\d,]+)\|/g;
  let m;
  while ((m = re.exec(text))) {
    const n = (x) => Number(x.replace(/,/g, ''));
    rows.push({ date: `${m[1]}-${m[2]}-${m[3]}`, buyLots: n(m[4]), sellLots: n(m[5]), netLots: n(m[7]) });
    re.lastIndex -= 1; // 下一列從同一個分隔符開始
  }
  return rows;
}

export async function fetchZco0(params, { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const res = await djFetch(buildZco0Url(params), { fetchImpl, timeoutMs });
  if (!res.ok) throw new Error(`fubon zco0 HTTP ${res.status}`);
  const html = decodeBig5(new Uint8Array(await res.arrayBuffer()));
  if (!/單一券商歷史明細/.test(html)) throw new Error(`zco0 ${params.code}/${params.b} 頁面格式不符`);
  return parseZco0(html);
}
