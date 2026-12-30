// netlify/functions/lib/nextday/collect.mjs
//
// M1 每日資料收集：抓取 → 存原始與解析結果（part）→ 組成 stockDaily／branchDaily／marketDaily。
//
// 設計重點：
// - 每個來源獨立成一個 part，各自記錄狀態（ok／nodata／error）。單一來源失敗不中斷其他來源。
// - 重跑同一天只補抓「尚未 ok」的來源（例如 18:30 時融資融券還沒公布，22:30 再補）。
// - 缺資料記 null 並在 sources 狀態標示，不補 0。
// - 證交所、富邦依序抓並暫停，避免短時間大量請求；櫃買與其他來源並行。

import { fetchJson } from './sources/http.mjs';
import * as twse from './sources/twse.mjs';
import * as tpex from './sources/tpex.mjs';
import { FUBON_HOST, fetchBranchDay, fetchMainForceRank, lastDjHost } from './sources/fubon.mjs';
import { NON_COMMON_INDUSTRY_CODES, industryName } from './industry.mjs';
import { keys } from './store.mjs';
import { toLite } from './strategies/trend.mjs';

const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function prevMonthIso(iso) {
  const d = new Date(`${iso.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
}

const isNoData = (err) => err?.name === 'NoDataError';
const mapToObject = (m) => Object.fromEntries(m);

/** 每個來源的抓取方式。group 決定是否需要和同組依序執行。 */
export function sourceDefinitions(date, { branches = [] } = {}) {
  // liveOnly：來源沒有歷史資料，只能在當天收集（回補時標為 unavailable，不算缺漏）。
  const lookback = addDays(date, -30);
  const defs = [
    { id: 'twseQuotes', group: 'twse', run: (o) => fetchJson(twse.twseUrls.miIndex(date), o).then((j) => twse.parseMiIndex(j, date)) },
    { id: 'twseInsti', group: 'twse', run: (o) => fetchJson(twse.twseUrls.t86(date), o).then((j) => mapToObject(twse.parseT86(j, date))) },
    { id: 'twseMargin', group: 'twse', run: (o) => fetchJson(twse.twseUrls.margin(date), o).then((j) => mapToObject(twse.parseMargin(j, date))) },
    { id: 'twseDisposal', group: 'twse', run: (o) => fetchJson(twse.twseUrls.punish(lookback, date), o).then(twse.parsePunish) },
    { id: 'twseDayTrade', group: 'twse', run: (o) => fetchJson(twse.twseUrls.dayTrade(date), o).then((j) => twse.parseDayTrade(j, date)) },
    { id: 'twseNotice', group: 'twse', run: (o) => fetchJson(twse.twseUrls.notice(date), o).then(twse.parseNotice) },
    {
      id: 'taiexHistory',
      group: 'twse',
      run: async (o) => {
        const prev = twse.parseFmtqik(await fetchJson(twse.twseUrls.fmtqik(prevMonthIso(date)), o));
        await sleep(o.pauseMs);
        const cur = twse.parseFmtqik(await fetchJson(twse.twseUrls.fmtqik(date), o));
        return [...prev, ...cur].filter((x) => x.date <= date);
      },
    },
    // 櫃買行情含上萬筆權證，只存 4 碼股票代號（普通股都是 4 碼），避免 part 過大。
    { id: 'tpexQuotes', group: 'tpex', run: (o) => fetchJson(tpex.tpexUrls.quotes(date), o).then((j) => tpex.parseQuotes(j, date).filter((q) => /^\d{4}$/.test(q.code))) },
    { id: 'tpexInsti', group: 'tpex', run: (o) => fetchJson(tpex.tpexUrls.insti(date), o).then((j) => mapToObject(tpex.parseInsti(j, date))) },
    { id: 'tpexMargin', group: 'tpex', run: (o) => fetchJson(tpex.tpexUrls.margin(date), o).then((j) => mapToObject(tpex.parseMargin(j, date))) },
    { id: 'tpexDisposal', group: 'tpex', run: (o) => fetchJson(tpex.tpexUrls.disposal(lookback, date), o).then(tpex.parseDisposal) },
    { id: 'tpexDayTrade', group: 'tpex', run: (o) => fetchJson(tpex.tpexUrls.dayTrade(date), o).then((j) => tpex.parseDayTrade(j, date)) },
    { id: 'tpexAttention', group: 'tpex', run: (o) => fetchJson(tpex.tpexUrls.attention(date), o).then(tpex.parseAttention) },
    { id: 'twseMainForceRank', group: 'fubon', liveOnly: true, run: (o) => fetchMainForceRank('TWSE', date, o) },
    { id: 'tpexMainForceRank', group: 'fubon', liveOnly: true, run: (o) => fetchMainForceRank('TPEx', date, o) },
  ];
  for (const b of branches.filter((x) => x.enabled !== false)) {
    defs.push({ id: `branch-${b.a}-${b.b}`, group: 'fubon', branch: b, run: (o) => fetchBranchDay(b, date, o) });
  }
  return defs;
}

async function runGroup(defs, opts) {
  const out = [];
  const pause = opts.pauseByGroup?.[defs[0]?.group] ?? opts.pauseMs;
  for (const [i, def] of defs.entries()) {
    if (opts.deadline && Date.now() > opts.deadline) {
      out.push({ def, status: 'skipped', error: '超過本次執行時限，留待下次補抓', ms: 0 });
      continue;
    }
    if (i > 0) await sleep(pause);
    const startedAt = Date.now();
    const timeoutMs = opts.timeoutByGroup?.[def.group] ?? opts.timeoutMs;
    try {
      const data = await def.run({ ...opts, timeoutMs, pauseMs: pause });
      // 富邦這組同一組內依序執行，剛跑完的這個來源用的就是 lastDjHost()
      out.push({ def, status: 'ok', data, ms: Date.now() - startedAt, ...(def.group === 'fubon' ? { host: lastDjHost() } : {}) });
    } catch (err) {
      out.push({ def, status: isNoData(err) ? 'nodata' : 'error', error: String(err?.message || err), ms: Date.now() - startedAt });
    }
  }
  return out;
}

/** 依 group 分組：同組依序、各組之間並行。 */
export async function fetchSources(defs, opts = {}) {
  const groups = new Map();
  for (const d of defs) groups.set(d.group, [...(groups.get(d.group) || []), d]);
  const results = await Promise.all([...groups.values()].map((g) => runGroup(g, opts)));
  return results.flat();
}

const pct = (a, b) => (a === null || b === null || !b ? null : Math.round((a / b) * 10000) / 100);

/** 由各 part 組出 marketDaily。 */
export function buildMarket(date, parts) {
  const q = parts.twseQuotes;
  const hist = parts.taiexHistory;
  let taiexMa20 = null;
  if (Array.isArray(hist)) {
    const closes = hist.filter((x) => x.date <= date).map((x) => x.close);
    if (closes.length >= 20 && hist.at(-1)?.date === date) {
      taiexMa20 = Math.round((closes.slice(-20).reduce((s, v) => s + v, 0) / 20) * 100) / 100;
    }
  }
  const b = q?.breadth;
  const taiexClose = q?.taiex?.close ?? null;
  return {
    date,
    taiexClose,
    taiexChangePct: q?.taiex?.changePct ?? null,
    taiexMa20,
    taiexVsMa20Pct: taiexMa20 ? pct(taiexClose - taiexMa20, taiexMa20) : null,
    advancers: b?.advancers ?? null,
    decliners: b?.decliners ?? null,
    unchanged: b?.unchanged ?? null,
    limitUp: b?.limitUp ?? null,
    limitDown: b?.limitDown ?? null,
    advancerRatio: b && b.advancers !== null && b.decliners !== null ? pct(b.advancers, b.advancers + b.decliners) : null,
  };
}

function disposalIndex(list, date) {
  const map = new Map();
  for (const d of list || []) {
    if (d.to < date) continue; // 已結束的處置不影響 T 或 T+1
    map.set(d.code, [...(map.get(d.code) || []), { from: d.from, to: d.to }]);
  }
  return map;
}

/** 由各 part 與公司清單組出 stockDaily（只含普通股）。 */
export function buildStocks(date, parts, companies) {
  const out = [];
  const markets = [
    {
      market: 'TWSE', quotes: parts.twseQuotes?.quotes, insti: parts.twseInsti, margin: parts.twseMargin, disposal: parts.twseDisposal,
      dayTrade: parts.twseDayTrade, attention: parts.twseNotice, rank: parts.twseMainForceRank,
    },
    {
      market: 'TPEx', quotes: parts.tpexQuotes, insti: parts.tpexInsti, margin: parts.tpexMargin, disposal: parts.tpexDisposal,
      dayTrade: parts.tpexDayTrade, attention: parts.tpexAttention, rank: parts.tpexMainForceRank,
    },
  ];
  const companyByCode = new Map((companies || []).map((c) => [`${c.market}:${c.code}`, c]));
  for (const m of markets) {
    if (!Array.isArray(m.quotes)) continue;
    const disp = disposalIndex(m.disposal, date);
    const attention = Array.isArray(m.attention) ? new Set(m.attention) : null;
    const rankByCode = new Map();
    if (m.rank) {
      for (const r of m.rank.buy) rankByCode.set(r.code, { side: 'buy', rank: r.rank, netLots: r.netLots });
      for (const r of m.rank.sell) rankByCode.set(r.code, { side: 'sell', rank: r.rank, netLots: r.netLots });
    }
    for (const q of m.quotes) {
      const c = companyByCode.get(`${m.market}:${q.code}`);
      if (!c || NON_COMMON_INDUSTRY_CODES.has(c.industryCode)) continue;
      const inst = m.insti ? m.insti[q.code] ?? null : null;
      const mg = m.margin ? m.margin[q.code] ?? null : null;
      out.push({
        date,
        code: q.code,
        name: c.name,
        market: m.market,
        industryCode: c.industryCode,
        industry: industryName(c.industryCode),
        open: q.open,
        high: q.high,
        low: q.low,
        close: q.close,
        prevClose: q.prevClose,
        changePct: q.changePct,
        volume: q.volume,
        value: q.value,
        note: q.note,
        foreignNet: inst?.foreignNet ?? null,
        trustNet: inst?.trustNet ?? null,
        dealerSelfNet: inst?.dealerSelfNet ?? null,
        dealerHedgeNet: inst?.dealerHedgeNet ?? null,
        marginBal: mg?.marginBal ?? null,
        marginPrevBal: mg?.marginPrevBal ?? null,
        shortBal: mg?.shortBal ?? null,
        shortPrevBal: mg?.shortPrevBal ?? null,
        disposal: m.disposal ? disp.get(q.code) ?? [] : null,
        // 當沖：名單上有列 = 當日可當沖；來源失敗時三個欄位皆為 null
        dayTradeEligible: m.dayTrade ? Boolean(m.dayTrade[q.code]) : null,
        dayTradeShares: m.dayTrade ? m.dayTrade[q.code]?.dayTradeShares ?? 0 : null,
        suspendShortFirst: m.dayTrade ? m.dayTrade[q.code]?.suspendShortFirst ?? null : null,
        attention: attention ? attention.has(q.code) : null,
        // 主力排行：null = 沒有資料（回補日或來源失敗）；{ side: 'none' } = 有資料但不在排行內
        mainForceRank: m.rank ? rankByCode.get(q.code) ?? { side: 'none', rank: null, netLots: null } : null,
      });
    }
  }
  return out;
}

/** 由分點 part 組出 branchDaily。 */
export function buildBranches(date, parts, branches) {
  const out = [];
  // 寫入個股當天漲跌幅，回吐率挑樣本時不必再讀整天的個股資料
  const chg = new Map();
  for (const q of [...(parts.twseQuotes?.quotes || []), ...(parts.tpexQuotes || [])]) chg.set(q.code, q.changePct);
  for (const b of branches) {
    const p = parts[`branch-${b.a}-${b.b}`];
    if (!p) continue;
    for (const r of p.rows) out.push({ date, brokerId: b.a, branchId: b.b, branchName: b.name, ...r, changePct: chg.has(r.code) ? chg.get(r.code) : null });
  }
  return out;
}

/** 公司清單（普通股與產業別），快取在 Blobs，超過 maxAgeDays 才重抓。 */
export async function loadCompanies(store, { fetchOpts = {}, maxAgeDays = 7, now = new Date() } = {}) {
  const cached = await store.get(keys.companies, { type: 'json' });
  const ageDays = cached ? (now - new Date(cached.fetchedAt)) / 86400000 : Infinity;
  if (cached && ageDays < maxAgeDays) return { list: cached.list, status: 'cached', fetchedAt: cached.fetchedAt };
  try {
    const [a, b] = await Promise.all([
      fetchJson(twse.twseUrls.companies(), fetchOpts).then(twse.parseCompanies),
      fetchJson(tpex.tpexUrls.companies(), fetchOpts).then(tpex.parseCompanies),
    ]);
    if (a.length < 500 || b.length < 500) throw new Error(`公司清單筆數異常：上市 ${a.length}、上櫃 ${b.length}`);
    const value = { fetchedAt: now.toISOString(), list: [...a, ...b] };
    await store.setJSON(keys.companies, value);
    return { list: value.list, status: 'ok', fetchedAt: value.fetchedAt };
  } catch (err) {
    if (cached) return { list: cached.list, status: 'stale', fetchedAt: cached.fetchedAt, error: String(err?.message || err) };
    throw err;
  }
}

/**
 * 收集某一天。已 ok 的來源不重抓（除非 force）；結果寫入 store。
 * @returns 當日狀態摘要
 */
export async function collectDay(date, { store, branches, config = {}, fetchImpl, force = false, now = new Date(), live = false }) {
  const startedAt = Date.now();
  const fetchOpts = {
    fetchImpl,
    timeoutMs: config.timeoutMs ?? 15000,
    pauseMs: config.pauseMs ?? 1500,
    timeoutByGroup: config.timeoutByGroup,
    pauseByGroup: config.pauseByGroup,
    deadline: config.budgetMs ? startedAt + config.budgetMs : null,
  };
  const prevStatus = (await store.get(keys.status(date), { type: 'json' })) || null;
  const sources = { ...(prevStatus?.sources || {}) };

  const allDefs = sourceDefinitions(date, { branches });
  for (const d of allDefs) {
    if (d.liveOnly && !live && sources[d.id]?.status !== 'ok') {
      sources[d.id] = { status: 'unavailable', fetchedAt: now.toISOString(), error: '此來源沒有歷史資料，只在當天排程收集' };
    }
  }
  const todo = allDefs.filter((d) => (force || sources[d.id]?.status !== 'ok') && (live || !d.liveOnly));

  // 第一階段：先抓上市、上櫃行情判斷是否開盤；兩邊都無資料就視為休市，不再抓其他來源。
  const QUOTE_IDS = new Set(['twseQuotes', 'tpexQuotes']);
  const results = await fetchSources(todo.filter((d) => QUOTE_IDS.has(d.id)), fetchOpts);
  const quoteState = (id) => results.find((r) => r.def.id === id)?.status ?? sources[id]?.status;
  const closed = quoteState('twseQuotes') === 'nodata' && quoteState('tpexQuotes') === 'nodata';
  if (!closed) results.push(...(await fetchSources(todo.filter((d) => !QUOTE_IDS.has(d.id)), fetchOpts)));

  const fetchedAt = now.toISOString();
  const freshParts = {};
  await Promise.all(results.map(async (r) => {
    if (r.status === 'ok') {
      let data = r.data;
      const writes = [];
      if (r.def.group === 'fubon' && data.raw) {
        writes.push(store.set(keys.raw(date, `${r.def.id}-E.html`), data.raw.E));
        writes.push(store.set(keys.raw(date, `${r.def.id}-B.html`), data.raw.B));
        data = { rows: data.rows, malformed: data.malformed };
      }
      freshParts[r.def.id] = data;
      writes.push(store.setJSON(keys.part(date, r.def.id), data));
      await Promise.all(writes);
      const count = Array.isArray(data) ? data.length : data.rows?.length ?? data.quotes?.length ?? data.buy?.length ?? Object.keys(data).length;
      sources[r.def.id] = { status: 'ok', fetchedAt, count, ms: r.ms, ...(r.host ? { host: r.host } : {}), ...(data.malformed?.length ? { malformed: data.malformed.length } : {}) };
    } else {
      sources[r.def.id] = { status: r.status, fetchedAt, error: r.error, ms: r.ms, attempts: (sources[r.def.id]?.attempts || 0) + 1 };
    }
  }));

  // 交易日判斷：上市與上櫃行情都回「無資料」視為休市。
  const tradingDay =
    sources.twseQuotes?.status === 'nodata' && sources.tpexQuotes?.status === 'nodata'
      ? false
      : sources.twseQuotes?.status === 'ok' || sources.tpexQuotes?.status === 'ok'
        ? true
        : null;

  let companies = { list: [], status: 'skipped' };
  if (tradingDay !== false) {
    try {
      companies = await loadCompanies(store, { fetchOpts, maxAgeDays: config.companiesMaxAgeDays ?? 7, now });
    } catch (err) {
      companies = { list: [], status: 'error', error: String(err?.message || err) };
    }
  }

  const parts = {};
  // 本次剛抓到的用記憶體中的資料；先前已成功的才從 store 讀回。
  await Promise.all(allDefs.filter((d) => sources[d.id]?.status === 'ok').map(async (d) => {
    parts[d.id] = freshParts[d.id] ?? (await store.get(keys.part(date, d.id), { type: 'json' }));
  }));
  const stocks = companies.list.length ? buildStocks(date, parts, companies.list) : [];
  const branchRows = buildBranches(date, parts, branches.filter((b) => b.enabled !== false));
  const market = buildMarket(date, parts);

  if (tradingDay !== false) {
    await Promise.all([
      store.setJSON(keys.stocks(date), stocks),
      store.setJSON(keys.lite(date), toLite(stocks)),
      store.setJSON(keys.branches(date), branchRows),
      store.setJSON(keys.market(date), market),
    ]);
  }

  const missing = allDefs.map((d) => d.id).filter((id) => !['ok', 'unavailable'].includes(sources[id]?.status));
  const status = {
    date,
    tradingDay,
    complete: tradingDay === true && missing.length === 0 && companies.list.length > 0,
    missing: tradingDay === false ? [] : missing,
    // 富邦抓不到、改用備用站（其他券商的同款 MoneyDJ 頁面）抓到的來源
    backup: Object.entries(sources).filter(([, s]) => s.status === 'ok' && s.host && s.host !== FUBON_HOST).map(([id, s]) => ({ id, host: s.host })),
    companies: { status: companies.status, fetchedAt: companies.fetchedAt ?? null, error: companies.error ?? null },
    counts: { stocks: stocks.length, branchRows: branchRows.length },
    configVersion: config.version ?? null,
    updatedAt: now.toISOString(),
    runs: (prevStatus?.runs || 0) + 1,
    sources,
  };
  await store.setJSON(keys.status(date), status);
  await updateIndex(store, status);
  return status;
}

async function updateIndex(store, status) {
  const index = (await store.get(keys.index, { type: 'json' })) || { dates: {} };
  index.dates[status.date] = {
    ...index.dates[status.date], // 保留計分程式寫入的 signals 欄位
    tradingDay: status.tradingDay,
    complete: status.complete,
    missing: status.missing,
    backup: status.backup,
    stocks: status.counts.stocks,
    branchRows: status.counts.branchRows,
    updatedAt: status.updatedAt,
  };
  await store.setJSON(keys.index, index);
}
