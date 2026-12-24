// 觀察分點頁：每日大買／大賣、標出在清單裡的個股。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { branchDayCards, branchSummary, isCommonStock, cardId, compareNet, netLabel, netSign, signalIndex } from '../../src/nextday/lib/branches.js';
import { loadBranchDay } from '../../src/nextday/lib/api.js';
import { mockBranchDay } from '../../src/nextday/mock/branches.js';
import { MOCK_DAYS } from '../../src/nextday/mock/index.js';
import { MOCK_BRANCHSTATS } from '../../src/nextday/mock/outcomes.js';

const r = (branchId, code, netLots, netAmtK, extra = {}) => ({ branchId, branchName: `分點${branchId}`, code, name: `股${code}`, netLots, netAmtK, changePct: 1, ...extra });

test('淨買賣顯示：金額優先，只有張數時寫張數，不帶正負號', () => {
  assert.equal(netLabel({ netAmtK: 56238, netLots: null }), '5,624 萬');
  assert.equal(netLabel({ netAmtK: 106860 }), '1.07 億');
  assert.equal(netLabel({ netAmtK: -906646 }), '9.07 億');
  assert.equal(netLabel({ netAmtK: null, netLots: -2210 }), '2,210 張');
  assert.equal(netLabel({ netAmtK: null, netLots: null }), null);
  // 兩項都有：張數／金額
  assert.equal(netLabel({ netAmtK: 56238, netLots: 1230 }), '1,230 張／5,624 萬');
  // 只有一項、有收盤價：換算另一項並標「約」
  assert.equal(netLabel({ netAmtK: 56238, netLots: null }, 45.6), '約 1,233 張／5,624 萬');
  assert.equal(netLabel({ netAmtK: null, netLots: -2210, close: 50 }), '2,210 張／約 1.10 億');
  assert.equal(netSign({ netAmtK: -5, netLots: 9 }), -1);
  assert.equal(netSign({ netAmtK: null, netLots: 9 }), 1);
  assert.equal(netSign({ netAmtK: 0 }), 0);
});

test('排序：有金額的依金額絕對值在前，只有張數的依張數在後', () => {
  const rows = [r('a', '1', 99999, null), r('a', '2', null, 100), r('a', '3', null, -500), r('a', '4', 10, null)];
  assert.deepEqual([...rows].sort(compareNet).map((x) => x.code), ['3', '2', '1', '4']);
});

test('每個分點各取大買、大賣前 N 名，順序照 branchstats', () => {
  const rows = [
    ...Array.from({ length: 12 }, (_, i) => r('B', String(1100 + i), null, (i + 1) * 100)),
    r('B', '2301', null, -300), r('B', '2302', -50, null), r('B', '2303', null, 0),
    r('A', '3301', 10, null),
  ];
  const stats = [{ branchId: 'A', name: '甲', rate: 0.5, samples: 9, flags: [] }, { branchId: 'B', name: '乙', rate: 0.3, samples: 4, flags: ['樣本不足'] }];
  const cards = branchDayCards(rows, stats, 10);
  assert.deepEqual(cards.map((c) => c.name), ['甲', '乙']);
  const b = cards[1];
  assert.equal(b.buys.length, 10);
  assert.equal(b.buys[0].code, '1111');
  assert.deepEqual(b.sells.map((x) => x.code), ['2301', '2302']);
  assert.ok(![...b.buys, ...b.sells].some((x) => x.code === '2303'), '淨額 0 不列');
  assert.equal(b.rate, 0.3);
  assert.deepEqual(b.flags, ['樣本不足']);
  // stats 沒列到的分點排在後面，名稱用 rows 的
  assert.deepEqual(branchDayCards([r('C', '4401', 1, null)], stats).map((c) => [c.name, c.rate]), [['分點C', null]]);
  assert.deepEqual(branchDayCards(null, stats), []);
});

test('只留普通股：ETF、主動式 ETF、權證、存託憑證都不列', () => {
  for (const c of ['2330', '6488', '9904']) assert.equal(isCommonStock(c), true, c);
  for (const c of ['0050', '00981A', '00878', '030001', '9105', '', null]) assert.equal(isCommonStock(c), false, String(c));
  const rows = [r('A', '00981A', null, 900000), r('A', '0050', null, 800000), r('A', '2330', null, 100), r('A', '9105', 50, null)];
  assert.deepEqual(branchDayCards(rows, [])[0].buys.map((x) => x.code), ['2330']);
});

test('清單索引：代號 → 分頁與 Tag 文字；卡片 id', () => {
  const idx = signalIndex([{ code: '1', strategy: 'S1' }, { code: '2', strategy: 'S2' }, { code: '3', strategy: 'NONE' }]);
  assert.deepEqual(idx.get('1'), { strategy: 'S1', tab: 'S1', label: 'S1 做多' });
  assert.equal(idx.get('2').label, 'S2 放空');
  assert.equal(idx.get('3').label, '其他');
  assert.equal(idx.get('9'), undefined);
  assert.equal(cardId('2344'), 'nd-card-2344');
});

test('範例 branchDaily：欄位齊全、大買大賣都有、有些股票在當天清單裡', () => {
  const rows = mockBranchDay('2026-12-10');
  const KEYS = ['branchId', 'branchName', 'brokerId', 'changePct', 'close', 'code', 'date', 'name', 'netAmtK', 'netLots', 'side'];
  for (const x of rows) {
    assert.deepEqual(Object.keys(x).sort(), KEYS);
    assert.equal(x.side, netSign(x) >= 0 ? 'buy' : 'sell');
  }
  const cards = branchDayCards(rows, MOCK_BRANCHSTATS);
  assert.ok(cards.some((c) => c.buys.length) && cards.some((c) => c.sells.length));
  assert.ok(rows.some((x) => x.netAmtK === null && x.netLots !== null), '至少一列只有張數');
  const idx = signalIndex(MOCK_DAYS['2026-12-10'].signals);
  assert.ok(rows.some((x) => idx.has(x.code)));
  assert.deepEqual(mockBranchDay('1999-01-01'), []);
});

test('讀取 branches：404 是沒有資料，出錯才改用範例', async () => {
  const fake = (status, body) => async () => ({ status, ok: status < 400, json: async () => body });
  assert.deepEqual(await loadBranchDay('2026-12-10', fake(404, null)), { data: null, empty: true, sample: false });
  const ok = await loadBranchDay('2026-12-10', fake(200, [r('A', '1', 1, null)]));
  assert.equal(ok.sample, false);
  assert.equal(ok.data.length, 1);
  const bad = await loadBranchDay('2026-12-10', fake(500, null));
  assert.equal(bad.sample, true);
  assert.ok(bad.data.length > 0);
  const wrong = await loadBranchDay('2026-12-10', fake(200, { rows: [] }));
  assert.equal(wrong.sample, true);
});

test('卡片的分點一行：依淨買金額排、最多 3 個、超過寫「等 N 家」', () => {
  const b = (branchName, netLots, netAmtK) => ({ branchName, netLots, netAmtK, replayRate: null, replaySamples: 0, flags: [] });
  const s1 = { strategy: 'S1', branches: [b('美林', null, 21760), b('凱基-台北', null, 56238), b('摩根大通', null, 106860), b('元大', 151, null), b('賣方', null, -9000)] };
  const sum = branchSummary(s1);
  assert.equal(sum.text, '分點：摩根大通 買 1.07 億 · 凱基-台北 買 5,624 萬 · 美林 買 2,176 萬 等 1 家');
  assert.equal(sum.more, 1, '賣超的分點不列在做多訊號');
  // 只有張數時寫張數
  assert.equal(branchSummary({ strategy: 'S1', branches: [b('元大', 151, null)] }).text, '分點：元大 買 151 張');
  // 放空訊號列出賣超的分點
  const s2 = branchSummary({ strategy: 'S2', branches: [b('凱基-台北', null, 62065), b('美林', -800, null)] });
  assert.equal(s2.text, '分點：凱基-台北 買 6,207 萬 · 美林 賣 800 張');
  assert.deepEqual(branchSummary({ strategy: 'NONE', branches: [] }), { items: [], more: 0, text: '' });
  assert.deepEqual(branchSummary({ strategy: 'S1', branches: [b('x', null, null)] }).items, []);
});

test('sameSideStocks：≥ 3 家分點一起大買或一起大賣才列，依家數再依合計金額排', async () => {
  const { sameSideStocks } = await import('../../src/nextday/lib/branches.js');
  const card = (name, buys = [], sells = []) => ({ name, buys, sells });
  const row = (code, amt) => ({ code, name: `股${code}`, close: 100, changePct: 5, netAmtK: amt, netLots: null });
  const cards = [
    card('甲', [row('1111', 50000), row('4444', 1000)], [row('2222', -9000)]),
    card('乙', [row('1111', 30000), row('4444', 1000)], [row('2222', -8000)]),
    card('丙', [row('1111', 10000), row('4444', 1000)], [row('2222', -7000)]),
    card('丁', [row('2222', 1000)], [row('1111', -5000)]),
    card('戊', [], [row('3333', -1000)]),
  ];
  const { buys, sells } = sameSideStocks(cards, 3);
  assert.deepEqual(buys.map((s) => [s.code, s.count, s.amountK]), [['1111', 3, 90000], ['4444', 3, 3000]]);
  assert.deepEqual(sells.map((s) => [s.code, s.count, s.amountK]), [['2222', 3, 24000]]);
  assert.deepEqual(buys[0].items.map((i) => i.name), ['甲', '乙', '丙']);
  assert.deepEqual(buys[0].others.map((i) => i.name), ['丁']);
  assert.deepEqual(sells[0].others.map((i) => i.name), ['丁']);
  assert.deepEqual(sameSideStocks(cards, 4), { buys: [], sells: [] });
});
