// 執行方式：npm run test:nextday
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildBranchUrl, decodeBig5, parseBranchPage, parseMainForceRank, mergeBranchUnits } from '../../netlify/functions/lib/nextday/sources/fubon.mjs';

const fx = (name) => decodeBig5(readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))));

test('buildBranchUrl：近一日與指定日期', () => {
  assert.equal(
    buildBranchUrl({ a: '9200', b: '9268' }),
    'https://stockchannelnew.sinotrade.com.tw/z/zg/zgb/zgb0.djhtm?a=9200&b=9268&c=E&d=1',
  );
  assert.equal(
    buildBranchUrl({ a: '9200', b: '9268', unit: 'B', date: '2026-09-01' }),
    'https://stockchannelnew.sinotrade.com.tw/z/zg/zgb/zgb0.djhtm?a=9200&b=9268&c=B&e=2026-9-1&f=2026-9-1',
  );
});

test('parseBranchPage：凱基-台北 張數頁（真實樣本 2026-12-11）', () => {
  const p = parseBranchPage(fx('zgb0_9200_9268_E_20261211.big5.html'));
  assert.equal(p.dataDate, '2026-12-11');
  assert.equal(p.unit, 'lots');
  assert.equal(p.brokerId, '9200');
  assert.equal(p.branchId, '9268');
  assert.equal(p.buy.length, 50);
  assert.equal(p.sell.length, 50);

  // ETF 列（名稱在 <a> 內）
  assert.deepEqual(p.buy[0], { code: '00712', name: '復華富時不動產', buy: 16479, sell: 1, net: 16478 });
  // 一般股票列（名稱由 GenLink2stk 腳本輸出）
  assert.deepEqual(p.buy.find((r) => r.code === '1802'), { code: '1802', name: '台玻', buy: 9684, sell: 6752, net: 2932 });
  // 賣超淨額為負
  assert.ok(p.sell.every((r) => r.net < 0));
  assert.deepEqual(p.malformed, []);
});

test('parseBranchPage：金額頁單位為仟元', () => {
  const p = parseBranchPage(fx('zgb0_9200_9268_B_20261211.big5.html'));
  assert.equal(p.unit, 'kNTD');
  assert.deepEqual(p.buy.find((r) => r.code === '2344'), { code: '2344', name: '華邦電', buy: 417197, sell: 252019, net: 165178 });
});

test('parseBranchPage：缺數字的列不補 0，記在 malformed', () => {
  const html = `<td class="t2" colspan="4">買超</td></tr>
<tr><td class="t4t1"><a href="javascript:Link2Stk('2330');">2330台積電</a></td>
<td class="t3n1" nowrap>--</td><td class="t3n1" nowrap>1</td></tr>
<tr><td class="t2" colspan="4">賣超</td></tr>`;
  const p = parseBranchPage(html);
  assert.deepEqual(p.buy, []);
  assert.deepEqual(p.malformed, [{ code: '2330', name: '台積電', side: 'buy' }]);
});

test('parseMainForceRank：上市一日排行（只有月/日）', () => {
  const r = parseMainForceRank(fx('zgk_F_twse_1d_20261211.big5.html'));
  assert.equal(r.monthDay, '12-11');
  assert.equal(r.buy.length, 50);
  assert.equal(r.sell.length, 50);
  assert.deepEqual(r.buy[0], { rank: 1, code: '00632R', netLots: 42357 });
  assert.ok(r.sell.every((x) => x.netLots < 0));
});

test('mergeBranchUnits：只出現在一頁的單位記 null', () => {
  const rows = mergeBranchUnits(
    { buy: [{ code: '1', name: 'A', buy: 10, sell: 2, net: 8 }], sell: [] },
    { buy: [{ code: '2', name: 'B', buy: 500, sell: 0, net: 500 }], sell: [] },
  );
  assert.deepEqual(rows.find((r) => r.code === '1').netAmtK, null);
  assert.deepEqual(rows.find((r) => r.code === '2').netLots, null);
});
