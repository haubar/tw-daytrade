import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UNCLASSIFIED, groupByIndustry } from '../../src/nextday/lib/group.js';
import { availableDates, dateOptionLabel, defaultDate, hasSignals } from '../../src/nextday/lib/dates.js';

test('依類股分組：組順序依組內第一檔，組內維持原排序', () => {
  const sorted = [
    { code: '1', industry: '航運' },
    { code: '2', industry: '半導體' },
    { code: '3', industry: '航運' },
    { code: '4', industry: null },
  ];
  const g = groupByIndustry(sorted);
  assert.deepEqual(g.map((x) => x.industry), ['航運', '半導體', UNCLASSIFIED]);
  assert.deepEqual(g[0].signals.map((x) => x.code), ['1', '3']);
  assert.deepEqual(groupByIndustry(undefined), []);
});

const index = {
  dates: {
    '2026-12-13': { tradingDay: false },
    '2026-12-11': { tradingDay: true, signals: null },
    '2026-12-10': { tradingDay: true, signals: { computedAt: 'x', count: 5, s1: 3, s2: 1, backfilled: false } },
    '2026-12-09': { tradingDay: true },
    bad: { tradingDay: true },
  },
};

test('availableDates：排除休市與格式錯誤，新到舊', () => {
  assert.deepEqual(availableDates(index), ['2026-12-11', '2026-12-10', '2026-12-09']);
  assert.deepEqual(availableDates(null), []);
});

test('signals 為 undefined 或 null 都當成沒有訊號', () => {
  assert.equal(hasSignals(index.dates['2026-12-11']), false);
  assert.equal(hasSignals(index.dates['2026-12-09']), false);
  assert.equal(hasSignals(index.dates['2026-12-10']), true);
});

test('defaultDate：最新有訊號的日期；都沒有就選最新；空索引回 null', () => {
  assert.equal(defaultDate(index), '2026-12-10');
  assert.equal(defaultDate({ dates: { '2026-12-09': {}, '2026-12-08': {} } }), '2026-12-09');
  assert.equal(defaultDate({ dates: {} }), null);
});

test('dateOptionLabel', () => {
  assert.equal(dateOptionLabel('2026-12-10', index.dates['2026-12-10']), '2026-12-10 · S1 3／S2 1');
  assert.equal(dateOptionLabel('2026-12-09', {}), '2026-12-09 · 尚無訊號');
  assert.equal(
    dateOptionLabel('2026-12-08', { signals: { s1: 1, s2: 0, backfilled: true } }),
    '2026-12-08 · S1 1／S2 0 · 補算',
  );
});
