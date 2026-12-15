// src/nextday/mock/branches.js
// 觀察分點頁的範例 branchDaily（PLAN「branchDaily」：date, brokerId, branchId, branchName, code, name, side, buy/sell, net, changePct）。
// 由範例訊號的 signal.branches 產生，再加幾筆不在清單裡的股票（ETF、賣超），讓「大買」「大賣」兩欄都有內容。

import { MOCK_DAYS } from './index.js';
import { MOCK_BRANCHSTATS } from './outcomes.js';

const statByName = new Map(MOCK_BRANCHSTATS.map((s) => [s.name, s]));

function row(date, branchName, code, name, netLots, netAmtK, changePct) {
  const st = statByName.get(branchName);
  const side = (netAmtK ?? netLots) >= 0 ? 'buy' : 'sell';
  return { date, brokerId: st?.brokerId ?? null, branchId: st?.branchId ?? branchName, branchName, code, name, side, netLots, netAmtK, changePct };
}

// 不在訊號清單裡的額外列：ETF 大買、權值股大賣，以及只有張數沒有金額的列
const EXTRA = [
  ['凱基-台北', '00631L', '元大台灣50正2', -3697, -906646, -1.2],
  ['凱基-台北', '009831', 'FT核心AI電力算力', 8116, 70362, null],
  ['摩根大通', '2330', '台積電', -1520, -1504800, -0.5],
  ['摩根大通', '00999A', '主動野村臺灣高息', 5355, null, 0.3],
  ['美林', '2317', '鴻海', -2210, -462000, -0.9],
];

export function mockBranchDay(date) {
  const day = MOCK_DAYS[date];
  if (!day) return [];
  const rows = day.signals.flatMap((s) =>
    (s.branches ?? []).map((b) => ({ ...row(date, b.branchName, s.code, s.name, b.netLots, b.netAmtK, s.changePct), close: s.close })),
  );
  return [...rows, ...EXTRA.map((e) => ({ ...row(date, ...e), close: null }))];
}
