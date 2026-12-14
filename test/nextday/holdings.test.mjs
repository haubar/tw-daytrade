// 分點剩餘張數（回測中，尚未接排程）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdingTargets, isCommonStock, summarizeHolding } from '../../netlify/functions/lib/nextday/holdings.mjs';

const r = (branchId, code, netLots, netAmtK) => ({ branchId, brokerId: 'X', code, name: code, netLots, netAmtK });

test('目標：每個分點大買、大賣各取前 N 檔普通股', () => {
  const rows = [
    r('A', '1101', 100, 500), r('A', '1102', 50, 900), r('A', '00981A', 999, 99999), r('A', '2201', -10, -700), r('A', '2202', 0, 0),
    r('B', '3301', 20, null),
  ];
  const t = holdingTargets(rows, 1);
  assert.deepEqual(t.map((x) => [x.branchId, x.code, x.side]), [['A', '1102', 'buy'], ['A', '2201', 'sell'], ['B', '3301', 'buy']]);
  assert.equal(isCommonStock('9105'), false);
});

test('庫存摘要：視窗內沒有紀錄的交易日算 0', () => {
  const z = [{ date: '2026-12-11', buyLots: 4087, sellLots: 2472, netLots: 1615 }, { date: '2026-12-14', buyLots: 2429, sellLots: 2950, netLots: -521 }];
  const s = summarizeHolding(z, ['2026-12-10', '2026-12-11', '2026-12-14']);
  assert.equal(s.netLots, 1094);
  assert.deepEqual(s.days.map((d) => d.netLots), [0, 1615, -521]);
});
