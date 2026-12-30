import test from 'node:test';
import assert from 'node:assert/strict';
import { checkCollect, checkScore, collectGap, scoreGap } from '../../netlify/functions/lib/nextday/safety.mjs';
import { keys, memoryStore } from '../../netlify/functions/lib/nextday/store.mjs';

test('collectGap：完整或非交易日不動作，有缺才補', () => {
  assert.equal(collectGap({ tradingDay: true, complete: true, missing: [] }), null);
  assert.equal(collectGap({ tradingDay: false, complete: false, missing: [] }), null);
  assert.equal(collectGap({ tradingDay: true, complete: false, missing: ['tpexMargin'] }), '缺 tpexMargin');
  assert.equal(collectGap(null), '當天還沒有收集紀錄');
});

test('scoreGap：訊號都完整不動作；資料不足或沒有訊號才補', () => {
  assert.equal(scoreGap({ market: { flags: [] }, signals: [{ flags: ['更新'] }, { flags: [] }] }), null);
  assert.equal(scoreGap({ market: { flags: [] }, signals: [] }), null);
  assert.equal(scoreGap({ market: { flags: [] }, signals: [{ flags: ['資料不足'] }, { flags: ['資料不足', '注意股'] }] }), '2 檔訊號資料不足');
  assert.equal(scoreGap({ market: { flags: ['資料不足'] }, signals: [] }), '大盤資料不足');
  assert.equal(scoreGap(null), '當天還沒有訊號');
  // 計分時缺分點、0 檔；後來補齊 → 要補算；還缺著 → 補算也沒用，不動作
  const empty = { market: { flags: [] }, signals: [], dataQuality: { missingSources: ['branch-9200-9268', 'twseMargin'] } };
  assert.equal(scoreGap(empty, { missing: [] }), '計分後補齊 branch-9200-9268、twseMargin');
  assert.equal(scoreGap(empty, { missing: ['twseMargin'] }), '計分後補齊 branch-9200-9268');
  assert.equal(scoreGap(empty, { missing: ['branch-9200-9268', 'twseMargin'] }), null);
  assert.equal(scoreGap({ ...empty, dataQuality: { missingSources: [] } }, { missing: [] }), null);
});

test('checkCollect／checkScore 讀 store；非交易日計分不動作', async () => {
  const store = memoryStore();
  const d = '2026-12-16';
  await store.setJSON(keys.status(d), { tradingDay: true, complete: true, missing: [] });
  assert.equal(await checkCollect(store, d), null);
  await store.setJSON(keys.index, { dates: { [d]: { tradingDay: false } } });
  assert.equal(await checkScore(store, d), null);
  await store.setJSON(keys.index, { dates: { [d]: { tradingDay: true } } });
  assert.equal(await checkScore(store, d), '當天還沒有訊號');
});
