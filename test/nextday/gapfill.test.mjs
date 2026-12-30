// 回吐率缺值補值（zco0）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fillGaps, findGaps, groupGaps, supplementLookup } from '../../netlify/functions/lib/nextday/gapfill.mjs';
import { buildZco0Url, decodeBig5, parseZco0 } from '../../netlify/functions/lib/nextday/sources/fubon.mjs';
import { computeReplayRates } from '../../netlify/functions/lib/nextday/strategies/replay.mjs';
import { keys, memoryStore } from '../../netlify/functions/lib/nextday/store.mjs';

const FIX = fileURLToPath(new URL('./fixtures/zco0_2344_9200_9268_20261101_20261211.big5.html', import.meta.url));
const CFG = { windowDays: 60, minSamples: 1, defaultRate: 0.5, aggregate: 'mean', sampleMinChangePct: 6, sampleNetLots: 500, sampleNetAmtK: 30000, gapfillPauseMs: 0 };
const r = (branchId, code, side, netLots) => ({ brokerId: '9200', branchId, code, side, netLots, netAmtK: null, changePct: 8 });

test('zco0：網址與解析（真實樣本 11/02–12/11）', () => {
  assert.equal(
    buildZco0Url({ code: '2344', a: '9200', b: '9268', from: '2026-11-01', to: '2026-12-11' }),
    'https://stockchannelnew.sinotrade.com.tw/z/zc/zco/zco0/zco0.djhtm?A=2344&BHID=9200&b=9268&C=1&D=2026-11-1&E=2026-12-11&ver=V3',
  );
  const rows = parseZco0(decodeBig5(readFileSync(FIX)));
  assert.equal(rows.length, 30);
  assert.deepEqual(rows[0], { date: '2026-12-11', buyLots: 4087, sellLots: 2472, netLots: 1616 });
  assert.deepEqual(rows.find((x) => x.date === '2026-12-10'), { date: '2026-12-10', buyLots: 4273, sellLots: 5862, netLots: -1589 });
});

const days = [
  { date: '2026-12-09', rows: [r('9268', '2344', 'buy', 1000), r('9268', '1111', 'buy', 50), r('9268', '0050', 'buy', 9000)] },
  { date: '2026-12-10', rows: [r('9268', '2344', 'buy', 500), r('9268', '3333', 'buy', 800)] }, // 2344 在榜上
  { date: '2026-12-11', rows: [] }, // 2344、3333 都不在榜上
];

test('findGaps／groupGaps：只找回吐率樣本（大漲大買普通股）且 T+1 不在榜上的', () => {
  const gaps = findGaps(days, {}, CFG);
  assert.deepEqual(gaps.map((g) => `${g.code}@${g.date}`).sort(), ['2344@2026-12-11', '3333@2026-12-11']);
  const groups = groupGaps([...gaps, { branchId: '9268', brokerId: '9200', code: '2344', date: '2026-11-20' }]);
  const g = groups.find((x) => x.code === '2344');
  assert.equal(g.from, '2026-11-20');
  assert.equal(g.to, '2026-12-11');
  // 已補過的不再列出
  assert.equal(findGaps(days, { '2026-12-11': { '9268:2344': 5, '9268:3333': 0 } }, CFG).length, 0);
});

test('fillGaps：補值寫入 supplement；區間內沒有紀錄的交易日記 0', async () => {
  const store = memoryStore();
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    if (/A=2344/.test(url)) return new Response(readFileSync(FIX));
    // 3333：頁面正常但沒有任何交易列
    return new Response(Buffer.from(readFileSync(FIX).toString('latin1').replace(/\d{4}\/\d{2}\/\d{2}/g, 'no-date'), 'latin1'));
  };
  const res = await fillGaps({ store, days, tradingDates: days.map((d) => d.date), cfg: CFG, fetchImpl });
  assert.equal(res.pages, 2);
  assert.equal(res.filled, 2);
  const supp = await store.get(keys.supplement, { type: 'json' });
  assert.equal(supp['2026-12-11']['9268:2344'], 1616);
  assert.equal(supp['2026-12-11']['9268:3333'], 0);

  // 再跑一次：沒有缺值，不抓任何頁面
  const again = await fillGaps({ store, days, tradingDates: days.map((d) => d.date), cfg: CFG, fetchImpl });
  assert.equal(again.pages, 0);
});

test('fillGaps：maxPages 限制，剩下的留到下次', async () => {
  const store = memoryStore();
  const res = await fillGaps({ store, days, tradingDates: days.map((d) => d.date), cfg: CFG, fetchImpl: async () => new Response(readFileSync(FIX)), maxPages: 1 });
  assert.equal(res.pages, 1);
  assert.equal(res.remaining, 1);
});

test('回吐率使用補值；查不到補值仍記缺值', () => {
  const supp = { '2026-12-11': { '9268:3333': -800 } };
  const rr = computeReplayRates(days, '2026-12-11', CFG, supplementLookup(supp)).get('9268');
  // 12-09：2344 隔天在榜（+500 加碼）→ 0；12-10：2344 → 無補值記缺值；3333 → 補值 −800 ÷ 800 = 1
  assert.equal(rr.samples, 2);
  assert.equal(rr.supplemented, 1);
  assert.equal(rr.missing, 1);
  assert.equal(rr.median, 0.5);
});
