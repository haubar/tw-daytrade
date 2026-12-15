import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNextdayQuotes, mergeQuotes } from '../netlify/functions/stock-search.mjs';
import { keys, memoryStore } from '../netlify/functions/lib/nextday/store.mjs';
import { searchQuotes } from '../netlify/functions/lib/stock-search.mjs';

test('上櫃即時來源失敗：用隔日沖資料補上櫃，上市仍用即時', async () => {
  const store = memoryStore();
  await store.setJSON(keys.index, { dates: { '2026-12-14': { tradingDay: true }, '2026-12-15': { tradingDay: true }, '2026-12-16': { tradingDay: false } } });
  await store.setJSON(keys.stocks('2026-12-15'), [
    { code: '1303', name: '南亞', market: 'TWSE', close: 186.5, prevClose: 201.5, volume: 1 },
    { code: '8234', name: '新漢', market: 'TPEx', close: 50, prevClose: 45.5, volume: 2 },
  ]);
  const fb = await loadNextdayQuotes(store);
  assert.deepEqual(fb[1], { code: '8234', name: '新漢', market: 'TPEx', close: 50, change: 4.5, volume: 2 });
  const live = [{ code: '1303', name: '南亞', market: 'TWSE', close: 186.5, change: -15, volume: 1 }];
  const merged = mergeQuotes(live, fb, ['TPEx']);
  assert.deepEqual(merged.map((q) => q.code), ['1303', '8234']);
  assert.equal(searchQuotes(merged, '新漢')[0].code, '8234');
});
