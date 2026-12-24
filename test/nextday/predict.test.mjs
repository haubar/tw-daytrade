import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPredictContext, poolCheck, predictStock } from '../../netlify/functions/lib/nextday/predict.mjs';
import { keys, memoryStore } from '../../netlify/functions/lib/nextday/store.mjs';
import config from '../../config/nextday.json' with { type: 'json' };

const stock = (o) => ({ code: '1234', name: '測試', market: 'TWSE', industry: '電子', open: 100, high: 104, low: 99, close: 102, prevClose: 100, changePct: 2, volume: 5_000_000, dayTradeEligible: true, disposal: [], ...o });

test('poolCheck：逐項回報候選池條件，漲幅不夠就不在池內', () => {
  const r = poolCheck({ stock: stock(), branchRows: [{ code: '1234', side: 'buy', netLots: 800, netAmtK: 80_000 }], tradeDate: '2026-01-06' }, config.pool);
  assert.equal(r.inPool, false);
  const failed = r.checks.filter((c) => c.pass === false).map((c) => c.label);
  assert.deepEqual(failed, [`當天漲幅 ≥ ${config.pool.s2MinChangePct}%（≥ ${config.pool.minChangePct}% 才看做多）`]);
  const noBranch = poolCheck({ stock: stock({ changePct: 8 }), branchRows: [], tradeDate: '2026-01-06' }, config.pool);
  assert.equal(noBranch.checks[0].pass, false);
  assert.match(noBranch.checks[0].detail, /都沒有買超/);
  assert.equal(poolCheck({ stock: stock({ changePct: 8 }), branchRows: [{ side: 'buy', netLots: 600, netAmtK: null }], tradeDate: '2026-01-06' }, config.pool).inPool, true);
});

async function setup() {
  const store = memoryStore();
  await store.setJSON(keys.index, { dates: { '2026-01-05': { tradingDay: true }, '2026-01-06': { tradingDay: true } } });
  await store.setJSON(keys.stocks('2026-01-05'), [stock({ close: 100 })]);
  await store.setJSON(keys.stocks('2026-01-06'), [stock(), { ...stock(), code: '5555', name: '清單股' }]);
  await store.setJSON(keys.branches('2026-01-06'), [{ code: '1234', side: 'buy', netLots: 800, netAmtK: 80_000, branchId: '9268', branchName: '凱基-台北' }]);
  await store.setJSON(keys.market('2026-01-06'), { taiexChangePct: 0.5, taiexVsMa20Pct: 1, advancerRatio: 55 });
  await store.setJSON(keys.signals('2026-01-06'), { date: '2026-01-06', tradeDate: '2026-01-07', signals: [{ code: '5555', name: '清單股', strategy: 'S1', position: 'half' }], excluded: [], replay: {} });
  return store;
}

test('predictStock：清單上的直接用清單訊號；不在清單上用同一套條件自己算並標自選試算', async () => {
  const store = await setup();
  const index = await store.get(keys.index, { type: 'json' });
  const ctx = await loadPredictContext(store, index, '2026-01-06', ['1234', '5555']);
  assert.equal(ctx.tradeDate, '2026-01-07');
  const listed = predictStock('5555', ctx, config);
  assert.deepEqual([listed.onList, listed.computed, listed.signal.position], [true, false, 'half']);
  const mine = predictStock('1234', ctx, config);
  assert.deepEqual([mine.onList, mine.computed, mine.pool.inPool], [false, true, false]);
  assert.ok(mine.signal.flags.includes('自選試算'));
  assert.equal(typeof mine.signal.pressure, 'number');
  assert.equal(mine.signal.branches.length, 1);
  assert.equal(predictStock('9999', ctx, config).available, false);
  // 沒有當天資料：回 null
  assert.equal(await loadPredictContext(store, index, '2026-01-07', ['1234']), null);
});
