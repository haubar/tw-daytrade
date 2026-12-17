import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareSignals, sortScore, sortSignals, splitByTab, tabOf } from '../../src/nextday/lib/sort.js';

const s = (code, o) => ({ code, strategy: 'S1', support: 50, pressure: 50, risk: 10, riskLevel: 'low', ...o });

test('tabOf：S1／S2／其他', () => {
  assert.equal(tabOf({ strategy: 'S1' }), 'S1');
  assert.equal(tabOf({ strategy: 'S2' }), 'S2');
  assert.equal(tabOf({ strategy: 'NONE' }), 'OTHER');
  assert.equal(tabOf({}), 'OTHER');
});

test('sortScore：S1 用 support − risk，S2 用 pressure − risk，其他用 pressure', () => {
  const x = { support: 60, pressure: 80, risk: 25 };
  assert.equal(sortScore(x, 'S1'), 35);
  assert.equal(sortScore(x, 'S2'), 55);
  assert.equal(sortScore(x, 'OTHER'), 80);
  assert.equal(sortScore({ support: null, risk: 10 }, 'S1'), null);
  assert.equal(sortScore({ support: 40, risk: null }, 'S1'), 40);
});

test('S1 依 support − risk 由高到低', () => {
  const out = sortSignals([s('A', { support: 60, risk: 30 }), s('B', { support: 55, risk: 5 }), s('C', { support: 70, risk: 10 })], 'S1');
  assert.deepEqual(out.map((x) => x.code), ['C', 'B', 'A']);
});

test('風險高一律排最後，即使分數最高', () => {
  const out = sortSignals(
    [s('H', { support: 99, risk: 10, riskLevel: 'high' }), s('L', { support: 40, risk: 30 }), s('M', { support: 50, risk: 5, riskLevel: 'medium' })],
    'S1',
  );
  assert.deepEqual(out.map((x) => x.code), ['M', 'L', 'H']);
});

test('同分依代號；缺分數排在有分數的後面；不改動輸入', () => {
  const input = [s('2330', { support: null }), s('2317'), s('1101')];
  const out = sortSignals(input, 'S1');
  assert.deepEqual(out.map((x) => x.code), ['1101', '2317', '2330']);
  assert.deepEqual(input.map((x) => x.code), ['2330', '2317', '1101']);
});

test('同輸入同結果（順序打亂後排序一致）', () => {
  const list = [s('3', { support: 70 }), s('1', { support: 70 }), s('2', { support: 80, riskLevel: 'high' }), s('4', { support: 65 })];
  const a = sortSignals(list, 'S1').map((x) => x.code);
  const b = sortSignals([...list].reverse(), 'S1').map((x) => x.code);
  assert.deepEqual(a, b);
  assert.equal(compareSignals(list[0], list[0], 'S1'), 0);
});

test('splitByTab 分頁並各自排序', () => {
  const out = splitByTab([
    s('A', { strategy: 'S2', pressure: 70, risk: 20 }),
    s('B', { strategy: 'S2', pressure: 90, risk: 10 }),
    s('C', { strategy: 'NONE', pressure: 30 }),
    s('D'),
  ]);
  assert.deepEqual(out.S1.map((x) => x.code), ['D']);
  assert.deepEqual(out.S2.map((x) => x.code), ['B', 'A']);
  assert.deepEqual(out.OTHER.map((x) => x.code), ['C']);
  assert.deepEqual(splitByTab(undefined), { S1: [], S2: [], OTHER: [] });
});

test('建議要做的排最前面：全倉 → 半倉 → 不做，同組內才看高風險與分數', () => {
  const out = sortSignals(
    [
      s('A', { position: 'none', support: 90, risk: 5 }),
      s('B', { position: 'half', support: 40, risk: 10 }),
      s('C', { position: 'full', support: 30, risk: 10 }),
      s('D', { position: 'half', support: 70, risk: 10, riskLevel: 'high' }),
      s('E', { position: 'half', support: 60, risk: 10 }),
    ],
    'S1',
  );
  assert.deepEqual(out.map((x) => x.code), ['C', 'E', 'B', 'D', 'A']);
});
