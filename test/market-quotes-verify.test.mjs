import test from 'node:test';
import assert from 'node:assert/strict';
import { findInMiIndex, findInTpexQuotes, verifyStock } from '../netlify/functions/lib/market-quotes.mjs';
import { keys, memoryStore } from '../netlify/functions/lib/nextday/store.mjs';

const MI = { stat: 'OK', tables: [{ fields: ['指數', '收盤指數'], data: [] }, { fields: ['證券代號', '證券名稱', '收盤價'], data: [['0050', '元大台灣50', '70.5']] }] };
const TP = { stat: 'ok', tables: [{ fields: ['代號', '名稱', '收盤'], data: [['006201', '元大富櫃50', '30.1']] }] };

test('原始行情找一檔（含 ETF）', () => {
  assert.deepEqual(findInMiIndex(MI, '0050'), { code: '0050', name: '元大台灣50', market: 'TWSE' });
  assert.deepEqual(findInTpexQuotes(TP, '006201'), { code: '006201', name: '元大富櫃50', market: 'TPEx' });
  assert.equal(findInMiIndex(MI, '9999'), null);
});

async function setup() {
  const store = memoryStore();
  await store.setJSON(keys.index, { dates: { '2026-12-15': { tradingDay: true } } });
  await store.setJSON(keys.stocks('2026-12-15'), [{ code: '8234', name: '新漢', market: 'TPEx' }]);
  return store;
}
const fakeFetch = (fail = false) => async (url) => {
  if (fail) throw new Error('timeout');
  const body = url.includes('twse') ? MI : TP;
  return { ok: true, arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(body)).buffer };
};

test('verifyStock：先查隔日沖資料，不打外部來源', async () => {
  let called = 0;
  const r = await verifyStock('8234', { store: await setup(), fetchImpl: async () => { called++; throw new Error('不該呼叫'); } });
  assert.deepEqual(r, { quote: { code: '8234', name: '新漢', market: 'TPEx' }, unavailable: false });
  assert.equal(called, 0);
});

test('verifyStock：隔日沖沒有就即時單獨查（ETF）', async () => {
  const store = await setup();
  assert.deepEqual((await verifyStock('0050', { store, fetchImpl: fakeFetch() })).quote, { code: '0050', name: '元大台灣50', market: 'TWSE' });
  assert.deepEqual((await verifyStock('006201', { store, fetchImpl: fakeFetch() })).quote.market, 'TPEx');
  assert.deepEqual(await verifyStock('9999', { store, fetchImpl: fakeFetch() }), { quote: null, unavailable: false });
  assert.deepEqual(await verifyStock('0050', { store, fetchImpl: fakeFetch(true) }), { quote: null, unavailable: true });
});
