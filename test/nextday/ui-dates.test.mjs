import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dateMark, dateSummary, dateToIso, isoToDate, missingDates, pickableDates, stepDate, weekdayLabel,
} from '../../src/nextday/lib/dates.js';

// 2026-12-27 訊號日下拉改日曆：日曆用到的純函式

test('dateSummary：不含日期的摘要', () => {
  assert.equal(dateSummary({ signals: { s1: 3, s2: 1 } }), '做多 3／放空 1 · 還沒對答案');
  assert.equal(dateSummary({ signals: { s1: 1, s2: 0, backfilled: true }, outcomes: { entered: 2 } }), '做多 1／放空 0 · 補算 · 已對答案：進場 2 檔');
  assert.equal(dateSummary(undefined), '尚無訊號');
});

test('pickableDates：只留有訊號的交易日；都沒有就退回全部交易日', () => {
  const idx = {
    dates: {
      '2026-12-14': { tradingDay: true, signals: null },
      '2026-12-13': { tradingDay: false },
      '2026-12-12': { tradingDay: true, signals: { s1: 1 } },
      '2026-12-11': { tradingDay: true, signals: { s1: 2 } },
    },
  };
  assert.deepEqual(pickableDates(idx), ['2026-12-12', '2026-12-11']);
  assert.deepEqual(pickableDates({ dates: { '2026-12-10': { tradingDay: true }, '2026-12-09': {} } }), ['2026-12-10', '2026-12-09']);
  assert.deepEqual(pickableDates(null), []);
});

test('dateMark：已對答案 done、還沒對答案 pending、沒訊號 null', () => {
  assert.equal(dateMark({ signals: { s1: 1 }, outcomes: { entered: 0 } }), 'done');
  assert.equal(dateMark({ signals: { s1: 1 }, outcomes: null }), 'pending');
  assert.equal(dateMark({ signals: null }), null);
  assert.equal(dateMark(undefined), null);
});

test('stepDate：在新到舊清單裡往前／往後跳', () => {
  const list = ['2026-12-10', '2026-12-08', '2026-12-03'];
  assert.equal(stepDate(list, '2026-12-08', -1), '2026-12-03');
  assert.equal(stepDate(list, '2026-12-08', 1), '2026-12-10');
  assert.equal(stepDate(list, '2026-12-03', -1), null);
  assert.equal(stepDate(list, '2026-12-10', 1), null);
  // 目前日期不在清單裡：跳到該方向最近的一天
  assert.equal(stepDate(list, '2026-12-05', -1), '2026-12-03');
  assert.equal(stepDate(list, '2026-12-05', 1), '2026-12-08');
  assert.equal(stepDate([], '2026-12-05', 1), null);
  assert.equal(stepDate(list, null, 1), null);
});

test('isoToDate／dateToIso：當地時間來回不跑掉', () => {
  const d = isoToDate('2024-01-02');
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate()], [2024, 0, 2]);
  assert.equal(dateToIso(d), '2024-01-02');
  assert.equal(dateToIso({ year: 2024, month: 11, day: 31 }), '2024-12-31');
  assert.equal(isoToDate('bad'), null);
  assert.equal(isoToDate(null), null);
  assert.equal(dateToIso(null), null);
});

test('missingDates：最舊到最新之間沒有資料的日子（跨月、跨年）', () => {
  assert.deepEqual(missingDates(['2026-01-02', '2025-12-30']), ['2025-12-31', '2026-01-01']);
  assert.deepEqual(missingDates(['2024-03-01', '2024-02-28']), ['2024-02-29']);
  assert.deepEqual(missingDates(['2026-12-10']), []);
  assert.deepEqual(missingDates([]), []);
});

test('weekdayLabel', () => {
  assert.equal(weekdayLabel('2026-12-27'), '週日');
  assert.equal(weekdayLabel('2024-01-02'), '週二');
  assert.equal(weekdayLabel('x'), '');
});
