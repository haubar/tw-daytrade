import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, addMonths, clampIso, monthGrid, moveFocus, parseIso, stepIn, weekdayOf } from '../../src/surge/lib/calendar.js';

test('parseIso：格式對才回結果', () => {
  assert.deepEqual(parseIso('2026-12-31'), { y: 2026, m: 11, d: 31 });
  assert.equal(parseIso('2026/12/31'), null);
  assert.equal(parseIso(null), null);
});

test('addDays／addMonths：跨月跨年、月底取月底', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2026-01-15', -1), '2025-12-15');
});

test('monthGrid：6 週 × 7 天、週日開頭，2026 年 12 月 1 日是週二', () => {
  const g = monthGrid(2026, 11);
  assert.equal(g.length, 6);
  assert.ok(g.every((w) => w.length === 7));
  assert.equal(g[0][0].iso, '2026-11-29');
  assert.equal(g[0][0].inMonth, false);
  assert.equal(g[0][2].iso, '2026-12-01');
  assert.equal(g[0][2].inMonth, true);
  assert.equal(g.flat().filter((c) => c.inMonth).length, 31);
});

test('monthGrid：1 日剛好是週日時第一格就是 1 日', () => {
  assert.equal(monthGrid(2026, 1)[0][0].iso, '2026-02-01');
});

test('moveFocus：方向鍵、換月、週首週尾、其他鍵回 null', () => {
  assert.equal(moveFocus('2026-12-10', 'ArrowLeft'), '2026-12-09');
  assert.equal(moveFocus('2026-12-10', 'ArrowDown'), '2026-12-17');
  assert.equal(moveFocus('2026-12-10', 'ArrowUp'), '2026-12-03');
  assert.equal(moveFocus('2026-12-10', 'PageDown'), '2027-01-10');
  assert.equal(moveFocus('2026-12-10', 'Home'), '2026-12-06'); // 2026-12-10 是週四
  assert.equal(moveFocus('2026-12-10', 'End'), '2026-12-12');
  assert.equal(moveFocus('2026-12-10', 'a'), null);
});

test('clampIso：夾在最舊與最新之間', () => {
  assert.equal(clampIso('2024-01-01', '2025-01-02', '2026-12-31'), '2025-01-02');
  assert.equal(clampIso('2027-02-01', '2025-01-02', '2026-12-31'), '2026-12-31');
  assert.equal(clampIso('2026-06-01', '2025-01-02', '2026-12-31'), '2026-06-01');
});

test('stepIn：只跳到有資料的日子，順序不拘，到頭回 null', () => {
  const dates = ['2026-12-31', '2026-12-29', '2026-12-30', '2026-12-25'];
  assert.equal(stepIn(dates, '2026-12-29', -1), '2026-12-25');
  assert.equal(stepIn(dates, '2026-12-29', 1), '2026-12-30');
  assert.equal(stepIn(dates, '2026-12-31', 1), null);
  assert.equal(stepIn(dates, '2026-12-25', -1), null);
  assert.equal(stepIn(dates, '2026-12-27', 1), '2026-12-29'); // 目前日不在清單時
  assert.equal(stepIn([], '2026-12-27', 1), null);
});

test('weekdayOf', () => {
  assert.equal(weekdayOf('2026-12-31'), '週四');
  assert.equal(weekdayOf('bad'), '');
});
