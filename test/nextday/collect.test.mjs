// 收集流程：用假的 fetch 依網址回傳 fixtures，不連網路。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collectDay, buildMarket } from '../../netlify/functions/lib/nextday/collect.mjs';
import { keys, memoryStore } from '../../netlify/functions/lib/nextday/store.mjs';
import * as twse from '../../netlify/functions/lib/nextday/sources/twse.mjs';
import * as tpex from '../../netlify/functions/lib/nextday/sources/tpex.mjs';

const path = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const D = '2026-12-11';
const BRANCHES = [{ name: '凱基-台北', a: '9200', b: '9268', enabled: true }];
const CONFIG = { pauseMs: 0, version: 'test' };
const NOW = new Date('2026-12-11T10:30:00Z');

const ROUTES = [
  [/MI_INDEX/, 'twse_MI_INDEX_20261211.json'],
  [/fund\/T86/, 'twse_T86_20261211.json'],
  [/MI_MARGN/, 'twse_MI_MARGN_20261211.json'],
  [/announcement\/punish/, 'twse_punish_20261111_20261211.json'],
  [/FMTQIK\?date=202611/, 'twse_FMTQIK_202611.json'],
  [/FMTQIK\?date=202612/, 'twse_FMTQIK_202612.json'],
  [/dailyQuotes/, 'tpex_dailyQuotes_20261211.json'],
  [/insti\/dailyTrade/, 'tpex_insti_20261211.json'],
  [/margin\/balance/, 'tpex_margin_20261211.json'],
  [/bulletin\/disposal/, 'tpex_disposal_20261111_20261211.json'],
  [/dayTrading\/TWTB4U/, 'twse_TWTB4U_20261211.json'],
  [/announcement\/notice/, 'twse_notice_20261211.json'],
  [/intraday\/stat/, 'tpex_intraday_stat_20261211.json'],
  [/bulletin\/attention/, 'tpex_attention_20261211.json'],
  [/zgk\.djhtm\?A=F&B=0/, 'zgk_F_twse_1d_20261211.big5.html'],
  [/zgk\.djhtm\?A=F&B=1/, 'zgk_F_tpex_1d_20261211.big5.html'],
  [/zgb0\.djhtm.*c=E/, 'zgb0_9200_9268_E_20261211.big5.html'],
  [/zgb0\.djhtm.*c=B/, 'zgb0_9200_9268_B_20261211.big5.html'],
];

function fakeFetch({ fail = [] } = {}) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    if (fail.some((re) => re.test(url))) return new Response('boom', { status: 500 });
    const hit = ROUTES.find(([re]) => re.test(url));
    if (!hit) return new Response('not found', { status: 404 });
    return new Response(readFileSync(path(hit[1])), { status: 200 });
  };
  fn.calls = calls;
  return fn;
}

async function seededStore() {
  const store = memoryStore();
  const list = [
    ...twse.parseCompanies(JSON.parse(readFileSync(path('twse_t187ap03_L_subset.json'), 'utf8'))),
    ...tpex.parseCompanies(JSON.parse(readFileSync(path('tpex_t187ap03_O_subset.json'), 'utf8'))),
  ];
  await store.setJSON(keys.companies, { fetchedAt: NOW.toISOString(), list });
  return store;
}

test('collectDay：全部來源成功 → complete，資料組合正確', async () => {
  const store = await seededStore();
  const status = await collectDay(D, { store, branches: BRANCHES, config: CONFIG, fetchImpl: fakeFetch(), now: NOW });
  assert.equal(status.tradingDay, true);
  assert.deepEqual(status.missing, []);
  assert.equal(status.complete, true);

  const stocks = await store.get(keys.stocks(D), { type: 'json' });
  // 只留普通股：ETF（00712）與存託憑證（9103）排除
  assert.ok(!stocks.some((s) => s.code === '00712'));
  assert.ok(!stocks.some((s) => s.code === '9103'));
  const s2344 = stocks.find((s) => s.code === '2344');
  assert.equal(s2344.name, '華邦電');
  assert.equal(s2344.industry, '半導體');
  assert.equal(s2344.marginBal, 77095);
  assert.equal(s2344.dealerSelfNet, -94102);
  assert.deepEqual(s2344.disposal, []);
  // 處置：已結束的期間不列；進行中的列出
  assert.deepEqual(stocks.find((s) => s.code === '6213').disposal, [{ from: '2026-12-08', to: '2026-12-16' }]);
  assert.deepEqual(stocks.find((s) => s.code === '8155').disposal, [{ from: '2026-12-11', to: '2026-12-17' }]);

  const branches = await store.get(keys.branches(D), { type: 'json' });
  const b = branches.find((r) => r.code === '2344');
  assert.deepEqual(b, {
    date: D, brokerId: '9200', branchId: '9268', branchName: '凱基-台北', code: '2344', name: '華邦電', side: 'buy',
    buyLots: 4087, sellLots: 2472, netLots: 1615, buyAmtK: 417197, sellAmtK: 252019, netAmtK: 165178, changePct: -7.34,
  });
  // 只出現在張數頁或金額頁其中之一的列，另一種單位記 null
  assert.ok(branches.some((r) => r.netLots !== null && r.netAmtK === null) || branches.some((r) => r.netAmtK !== null && r.netLots === null));

  const market = await store.get(keys.market(D), { type: 'json' });
  assert.equal(market.taiexClose, 36814.39);
  assert.equal(market.advancerRatio, 4.27);
  assert.ok(market.taiexMa20 > 0);

  assert.ok(await store.get(keys.raw(D, 'branch-9200-9268-E.html')));

  // 當沖名單：2344 可當沖；2330 暫停先賣後買；處置中的 6213、8155 不在名單上
  assert.equal(s2344.dayTradeEligible, true);
  assert.equal(s2344.dayTradeShares, 33138000);
  assert.equal(s2344.suspendShortFirst, false);
  assert.equal(stocks.find((s) => s.code === '2330').suspendShortFirst, true);
  assert.equal(stocks.find((s) => s.code === '6213').dayTradeEligible, false);
  assert.equal(stocks.find((s) => s.code === '8155').dayTradeEligible, false);
  assert.equal(stocks.find((s) => s.code === '1591')?.attention ?? true, true);
  assert.equal(s2344.attention, false);
  // 回補（非 live）：主力排行標為 unavailable，不算缺漏，欄位為 null
  assert.equal(status.sources.twseMainForceRank.status, 'unavailable');
  assert.equal(s2344.mainForceRank, null);
});

test('collectDay：live 模式收主力排行', async () => {
  const store = await seededStore();
  const status = await collectDay(D, { store, branches: BRANCHES, config: CONFIG, fetchImpl: fakeFetch(), now: NOW, live: true });
  assert.equal(status.complete, true);
  assert.equal(status.sources.twseMainForceRank.status, 'ok');
  const stocks = await store.get(keys.stocks(D), { type: 'json' });
  assert.deepEqual(stocks.find((s) => s.code === '2344').mainForceRank.side !== undefined, true);
});

test('collectDay：單一來源失敗不中斷，缺值記 null；重跑只補抓失敗來源', async () => {
  const store = await seededStore();
  const first = await collectDay(D, { store, branches: BRANCHES, config: CONFIG, fetchImpl: fakeFetch({ fail: [/MI_MARGN/] }), now: NOW });
  assert.equal(first.complete, false);
  assert.deepEqual(first.missing, ['twseMargin']);
  assert.equal(first.sources.twseMargin.status, 'error');
  const stocks = await store.get(keys.stocks(D), { type: 'json' });
  assert.equal(stocks.find((s) => s.code === '2344').marginBal, null);
  assert.equal(stocks.find((s) => s.code === '8155').marginBal, 2383); // 上櫃不受影響

  const fetch2 = fakeFetch();
  const second = await collectDay(D, { store, branches: BRANCHES, config: CONFIG, fetchImpl: fetch2, now: NOW });
  assert.equal(second.complete, true);
  assert.equal(second.runs, 2);
  assert.deepEqual(fetch2.calls.length, 1);
  assert.match(fetch2.calls[0], /MI_MARGN/);
  const stocks2 = await store.get(keys.stocks(D), { type: 'json' });
  assert.equal(stocks2.find((s) => s.code === '2344').marginBal, 77095);
});

test('collectDay：富邦回應日期與要求不同 → 該分點記 error，其他照常', async () => {
  const store = await seededStore();
  const status = await collectDay('2026-12-11', {
    store, branches: [{ name: '凱基-台北', a: '9200', b: '9268' }], config: CONFIG, now: NOW,
    fetchImpl: async (url) => {
      if (/zgb0/.test(url)) {
        const html = readFileSync(path('zgb0_9200_9268_E_20261211.big5.html')).toString('latin1').replace('20261211', '20261210');
        return new Response(Buffer.from(html, 'latin1'));
      }
      return fakeFetch()(url);
    },
  });
  assert.equal(status.sources['branch-9200-9268'].status, 'error');
  assert.match(status.sources['branch-9200-9268'].error, /資料日期/);
  assert.equal(status.sources.twseQuotes.status, 'ok');
});

test('collectDay：休市（上市上櫃都無資料）→ 不抓其他來源、不寫資料', async () => {
  const store = await seededStore();
  const calls = [];
  const status = await collectDay('2026-12-13', {
    store, branches: BRANCHES, config: CONFIG, now: NOW,
    fetchImpl: async (url) => {
      calls.push(url);
      if (/MI_INDEX/.test(url)) return Response.json({ stat: '很抱歉，沒有符合條件的資料!' });
      if (/dailyQuotes/.test(url)) return Response.json({ stat: 'ok', date: '20261213', tables: [{ fields: [], data: [] }] });
      throw new Error(`休市不應抓 ${url}`);
    },
  });
  assert.equal(status.tradingDay, false);
  assert.equal(calls.length, 2);
  assert.equal(await store.get(keys.stocks('2026-12-13'), { type: 'json' }), null);
  const index = await store.get(keys.index, { type: 'json' });
  assert.equal(index.dates['2026-12-13'].tradingDay, false);
});

test('buildMarket：20 日線資料不足時記 null', () => {
  const m = buildMarket(D, {
    twseQuotes: { taiex: { close: 100, changePct: -1 }, breadth: { advancers: 30, decliners: 70, unchanged: 0 } },
    taiexHistory: [{ date: D, close: 100 }],
  });
  assert.equal(m.taiexMa20, null);
  assert.equal(m.advancerRatio, 30);
});

test('collectDay：富邦 410 → 改抓備用站，記下是哪一站；富邦正常時不記 backup', async () => {
  const { resetDjHost } = await import('../../netlify/functions/lib/nextday/sources/fubon.mjs');
  resetDjHost();
  const store = await seededStore();
  const base = fakeFetch();
  const fetchImpl = async (url) => (url.startsWith('https://fubon-ebrokerdj.fbs.com.tw') ? new Response('', { status: 410 }) : base(url));
  const status = await collectDay(D, { store, branches: BRANCHES, config: CONFIG, fetchImpl, now: NOW, live: true });
  assert.equal(status.complete, true);
  assert.equal(status.sources['branch-9200-9268'].host, 'https://stockchannelnew.sinotrade.com.tw');
  assert.deepEqual(status.backup.map((b) => b.id).sort(), ['branch-9200-9268', 'tpexMainForceRank', 'twseMainForceRank']);
  const index = await store.get(keys.index, { type: 'json' });
  assert.equal(index.dates[D].backup.length, 3);

  resetDjHost();
  const store2 = await seededStore();
  const ok = await collectDay(D, { store: store2, branches: BRANCHES, config: CONFIG, fetchImpl: fakeFetch(), now: NOW, live: true });
  assert.deepEqual(ok.backup, []);
  assert.equal(ok.sources['branch-9200-9268'].host, 'https://fubon-ebrokerdj.fbs.com.tw');
  resetDjHost();
});
