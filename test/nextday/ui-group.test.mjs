import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UNCLASSIFIED, groupByIndustry } from '../../src/nextday/lib/group.js';
import { availableDates, dateOptionLabel, defaultDate, hasOutcomes, hasSignals, prevOutcomeDate } from '../../src/nextday/lib/dates.js';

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
  assert.equal(dateOptionLabel('2026-12-10', index.dates['2026-12-10']), '2026-12-10 · 做多 3／放空 1 · 還沒對答案');
  assert.equal(dateOptionLabel('2026-12-09', {}), '2026-12-09 · 尚無訊號');
  assert.equal(
    dateOptionLabel('2026-12-08', { signals: { s1: 1, s2: 0, backfilled: true } }),
    '2026-12-08 · 做多 1／放空 0 · 補算 · 還沒對答案',
  );
  assert.equal(
    dateOptionLabel('2026-12-07', { signals: { s1: 2, s2: 1 }, outcomes: { count: 3, entered: 2 } }),
    '2026-12-07 · 做多 2／放空 1 · 已對答案：進場 2 檔',
  );
  assert.equal(
    dateOptionLabel('2026-12-06', { signals: { s1: 1, s2: 0 }, outcomes: { count: 1, entered: 0 } }),
    '2026-12-06 · 做多 1／放空 0 · 已對答案：沒有進場',
  );
});

test('prevOutcomeDate：選定日期之前最新一個已有結果的訊號日', () => {
  const idx = {
    dates: {
      '2026-12-16': { tradingDay: true, signals: { s1: 9 }, outcomes: null },
      '2026-12-15': { tradingDay: true, signals: { s1: 4 }, outcomes: { entered: 2 } },
      '2026-12-14': { tradingDay: true, signals: { s1: 2 }, outcomes: { entered: 0 } },
      '2026-12-13': { tradingDay: false, outcomes: { entered: 0 } },
    },
  };
  assert.equal(hasOutcomes(idx.dates['2026-12-16']), false);
  assert.equal(hasOutcomes(idx.dates['2026-12-15']), true);
  assert.equal(prevOutcomeDate(idx, '2026-12-16'), '2026-12-15');
  assert.equal(prevOutcomeDate(idx, '2026-12-15'), '2026-12-14');
  assert.equal(prevOutcomeDate(idx, '2026-12-14'), null);
  assert.equal(prevOutcomeDate(idx, null), null);
});
