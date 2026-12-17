import { test } from 'node:test';
import { GROUP_TABS } from '../../src/nextday/lib/outcome.js';
import assert from 'node:assert/strict';
import {
  availableSegments, describeBranch, describeRow, fmtYuan, groupKeyLabel, isSampleShort, isSecondaryRow, longRunWarning, outcomeBadge, outcomeMap,
  perCapital, plainSkipReason, replayRateLabel, rowsFor, summarizeNotes, summarizeOutcomes,
} from '../../src/nextday/lib/outcome.js';
import { GLOSSARY } from '../../src/nextday/lib/glossary.js';
import { MOCK_BRANCHSTATS, MOCK_OUTCOMES, MOCK_REPORT } from '../../src/nextday/mock/outcomes.js';
import { loadBranchStats, loadOutcomes, loadReport } from '../../src/nextday/lib/api.js';

test('10 萬元換算與金額格式', () => {
  assert.equal(perCapital(0.31), 310);
  assert.equal(perCapital(-3.44), -3440);
  assert.equal(perCapital(null), null);
  assert.equal(fmtYuan(310), '+310 元');
  assert.equal(fmtYuan(-3440), '−3,440 元');
  assert.equal(fmtYuan(0), '0 元');
  assert.equal(fmtYuan(null), '—');
});

test('結果徽章：賺、賠、停損、沒進場、沒有結果', () => {
  assert.deepEqual(outcomeBadge({ entered: true, netPct: 1.55, stopped: false }), { tone: 'win', text: '隔天：進場，賺 1.55%' });
  assert.deepEqual(outcomeBadge({ entered: true, netPct: -0.8, stopped: false }), { tone: 'loss', text: '隔天：進場，賠 0.80%' });
  assert.deepEqual(outcomeBadge({ entered: true, netPct: -3.44, stopped: true }), { tone: 'stop', text: '隔天：停損，賠 3.44%' });
  assert.deepEqual(outcomeBadge({ entered: false, skipReason: '開盤超過 +6%' }), { tone: 'skip', text: '隔天：沒進場（開盤漲太多（超過 6%））' });
  assert.equal(outcomeBadge({ entered: true, netPct: null }).tone, 'skip');
  assert.equal(outcomeBadge(null), null);
  assert.equal(plainSkipReason('新原因'), '新原因');
});

test('outcomeMap 只取 outcomes，不含對照組', () => {
  const m = outcomeMap(MOCK_OUTCOMES['2026-12-10']);
  assert.ok(m.has('2618'));
  assert.ok(!m.has('2603'));
  assert.equal(outcomeMap(null).size, 0);
});

test('範圍：省略的範圍不出現，依全部／即時／歷史重建順序', () => {
  assert.deepEqual(availableSegments(MOCK_REPORT).map((s) => s.id), ['all', 'historical']);
  assert.deepEqual(availableSegments(null), []);
});

test('rowsFor：篩範圍並依固定順序', () => {
  const rows = rowsFor(MOCK_REPORT, 'riskLevel', 'all');
  assert.deepEqual(rows.map((r) => r.key), ['low', 'medium', 'high']);
  assert.deepEqual(rowsFor(MOCK_REPORT, 'strategy', 'live'), []);
  // 主要比較是「建議要做的 S1」對對照組，全部 S1 退到最後當參考
  assert.deepEqual(rowsFor(MOCK_REPORT, 'control', 'all').map((r) => r.key), ['S1_ACTIONABLE', 'CONTROL', 'S1']);
  assert.deepEqual(rowsFor(MOCK_REPORT, 'position', 'all').map((r) => r.key), ['full', 'half', 'none']);
  const custom = { groups: { label: [{ key: 'Z' }, { key: '無優勢' }, { key: '偏多觀察' }] } };
  assert.deepEqual(rowsFor(custom, 'label', 'all').map((r) => r.key), ['偏多觀察', '無優勢', 'Z']);
});

test('樣本不足只看 sample 欄位', () => {
  assert.equal(isSampleShort({ sample: '不足', entered: 500 }), true);
  assert.equal(isSampleShort({ sample: null, entered: 5 }), false);
});

test('分組名稱白話', () => {
  assert.equal(groupKeyLabel('strategy', 'S1'), 'S1 做多');
  assert.equal(groupKeyLabel('control', 'CONTROL'), '對照組');
  assert.equal(groupKeyLabel('marketState', 'bearish'), '大盤偏空');
  assert.equal(groupKeyLabel('riskLevel', 'high'), '風險高');
  assert.equal(groupKeyLabel('label', '偏多觀察'), '偏多觀察');
  assert.equal(groupKeyLabel('control', 'S1_ACTIONABLE'), '建議要做的 S1 做多');
  assert.equal(groupKeyLabel('control', 'S1'), '全部 S1 做多（含系統建議不做的）');
  assert.equal(groupKeyLabel('position', 'full'), '全倉（照正常金額做）');
  assert.equal(groupKeyLabel('position', 'half'), '半倉（只用一半金額）');
  assert.equal(groupKeyLabel('position', 'none'), '不做（系統建議跳過）');
});

test('報表預設先看「建議要做的做多 vs 對照組」，全部 S1 只當參考', () => {
  assert.equal(GROUP_TABS[0].id, 'control');
  assert.equal(GROUP_TABS[0].label, '建議要做的做多 vs 對照組');
  assert.ok(GROUP_TABS.some((g) => g.id === 'position'));
  assert.equal(isSecondaryRow('control', 'S1'), true);
  assert.equal(isSecondaryRow('control', 'S1_ACTIONABLE'), false);
  assert.equal(isSecondaryRow('strategy', 'S1'), false);
});

test('名詞解釋包含新項目', () => {
  for (const t of ['建議要做的做多', '部位建議', '試行門檻']) assert.ok(GLOSSARY.some((g) => g.term === t), t);
  assert.match(GLOSSARY.find((g) => g.term === '試行門檻').text, /保守看待/);
});

test('白話結論句', () => {
  const r = { key: 'S1', count: 62, entered: 41, wins: 19, stopped: 9, winRate: 46.34, avgNetPct: -0.12, maxLossPct: -3.44 };
  assert.equal(
    describeRow(r, 'strategy'),
    'S1 做多：62 檔中，隔天進場 41 次，其中 19 次賺錢（46%），9 次停損出場；平均每次賠 0.12%（已扣手續費和稅），以 10 萬元換算約 −120 元；最慘一次賠 3.44%。',
  );
  assert.equal(describeRow({ key: 'NONE', count: 37, entered: 0 }, 'strategy'), '不操作（多空拉鋸／無優勢）：共 37 檔，隔天都沒有符合條件進場。');
  assert.equal(describeRow({ key: 'S2', count: 0 }, 'strategy'), 'S2 放空：這段期間沒有資料。');
  assert.match(describeRow({ key: 'low', count: 5, entered: 2, wins: 2, winRate: 100, avgNetPct: 0.62, maxLossPct: 0.1 }, 'riskLevel'), /平均每次賺 0.62%.*\+620 元；最慘一次也賺 0\.10%。$/);
});

test('白話摘要用賺／賠／打平寫，不會把虧損讀成賺錢', () => {
  const base = { key: 'S1', count: 10, entered: 4, wins: 1, winRate: 25 };
  // 負數
  const neg = describeRow({ ...base, avgNetPct: -0.22, maxLossPct: -3.44 }, 'strategy');
  assert.match(neg, /平均每次賠 0\.22%（已扣手續費和稅），以 10 萬元換算約 −220 元；最慘一次賠 3\.44%。$/);
  assert.doesNotMatch(neg, /每次賺|也賺/);
  // 正數
  const pos = describeRow({ ...base, avgNetPct: 0.31, maxLossPct: 0.05 }, 'strategy');
  assert.match(pos, /平均每次賺 0\.31%（已扣手續費和稅），以 10 萬元換算約 \+310 元；最慘一次也賺 0\.05%。$/);
  assert.doesNotMatch(pos, /每次賠|一次賠/);
  // 0
  const zero = describeRow({ ...base, avgNetPct: 0, maxLossPct: 0 }, 'strategy');
  assert.match(zero, /平均每次打平（已扣手續費和稅），以 10 萬元換算約 0 元；最慘一次打平。$/);
  assert.doesNotMatch(zero, /[賺賠] 0/);
});

test('分點一句說明', () => {
  assert.equal(describeBranch({ samples: 120, rate: 0.42, flags: [] }), '過去 120 次大買之後，隔天平均賣掉約 42%。');
  assert.equal(describeBranch({ samples: 120, rate: 0.42, flags: [] }, 'mean'), '過去 120 次大買之後，隔天平均賣掉約 42%。');
  assert.equal(describeBranch({ samples: 120, rate: 0.42, flags: [] }, 'median'), '過去 120 次大買之後，隔天通常賣掉約 42%（取中間值，不受極端值影響）。');
  assert.equal(replayRateLabel('mean'), '回吐率（隔天賣掉的比例，平均）');
  assert.equal(replayRateLabel('median'), '回吐率（隔天賣掉的比例，中間值）');
  assert.equal(describeBranch({ samples: 12, rate: 0.5, flags: ['樣本不足'] }), '只有 12 次紀錄，還不夠判斷，暫時用預設值 50% 計算。');
  assert.equal(describeBranch({ samples: 0, rate: 0.5 }), '還沒有足夠的紀錄，無法估計。');
  assert.equal(describeBranch({ samples: 3, rate: null }), '有 3 次紀錄，但回吐率無法計算。');
});

test('資料備註依項目合併', () => {
  const notes = ['3305 集中度：超過時限，未抓取', '6285 集中度：超過時限，未抓取', '範例資料：數字為虛構'];
  assert.deepEqual(summarizeNotes(notes), ['範例資料：數字為虛構', '集中度：超過時限，未抓取（2 檔：3305、6285）']);
  const many = Array.from({ length: 7 }, (_, i) => `${2300 + i} 集中度：逾時`);
  assert.equal(summarizeNotes(many)[0], '集中度：逾時（7 檔：2300、2301、2302、2303、2304…）');
  assert.deepEqual(summarizeNotes(undefined), []);
});

test('名詞解釋涵蓋報表與分點頁用到的名詞', () => {
  const terms = new Set(GLOSSARY.map((g) => g.term));
  for (const t of ['進場', '停損', '賺錢比例（勝率）', '平均每次賺賠（期望值）', '最慘一次', '對照組', '保守近似', '樣本不足', '即時／歷史重建', '隔日沖', '回吐率']) {
    assert.ok(terms.has(t), t);
  }
});

const OUTCOME_KEYS = [
  'code', 'name', 'strategy', 'label', 'riskLevel', 'position', 'marketState', 'historical', 'side', 'prevClose', 'open', 'high',
  'low', 'close', 'gapPct', 'toHighPct', 'toLowPct', 'o2cPct', 'entered', 'skipReason', 'stopped', 'exitPrice', 'grossPct',
  'netPct', 'win', 'flags',
].sort();
const ROW_KEYS = ['key', 'segment', 'count', 'entered', 'wins', 'stopped', 'winRate', 'avgNetPct', 'maxLossPct', 'sumNetPct', 'sample'].sort();
const BRANCH_KEYS = ['branchId', 'brokerId', 'name', 'enabled', 'asOf', 'rate', 'mean', 'median', 'samples', 'missing', 'supplemented', 'flags'].sort();

test('M3 範例資料符合 SIGNAL_SCHEMA', () => {
  for (const d of Object.values(MOCK_OUTCOMES)) {
    assert.deepEqual(Object.keys(d).sort(), ['approx', 'computedAt', 'control', 'costPct', 'date', 'outcomes', 'tradeDate']);
    for (const o of [...d.outcomes, ...d.control]) {
      assert.deepEqual(Object.keys(o).sort(), OUTCOME_KEYS, o.code);
      if (!o.entered) {
        assert.ok(o.skipReason);
        assert.equal(o.netPct, null);
      } else {
        assert.equal(o.skipReason, null);
        assert.equal(o.win, o.netPct > 0);
      }
    }
    assert.ok(d.control.every((o) => o.strategy === 'CONTROL'));
  }
  for (const rows of Object.values(MOCK_REPORT.groups)) for (const r of rows) assert.deepEqual(Object.keys(r).sort(), ROW_KEYS);
  for (const o of MOCK_REPORT.recent) assert.ok(o.date);
  for (const b of MOCK_BRANCHSTATS) assert.deepEqual(Object.keys(b).sort(), BRANCH_KEYS);
  const all = Object.values(MOCK_OUTCOMES).flatMap((d) => d.outcomes);
  assert.ok(all.some((o) => o.stopped) && all.some((o) => o.win) && all.some((o) => !o.entered));
  assert.ok(Object.values(MOCK_REPORT.groups).flat().some((r) => r.sample === null), '要有樣本足夠的列');
});

const fakeFetch = (status, body) => async () => ({ status, ok: status >= 200 && status < 300, json: async () => body });

test('M3 讀取：404＝尚無資料；出錯改用範例；格式不符也改用範例', async () => {
  assert.deepEqual(await loadReport(fakeFetch(404, {})), { data: null, empty: true, sample: false });
  const bad = await loadReport(fakeFetch(500, null));
  assert.equal(bad.sample, true);
  assert.equal(bad.data, MOCK_REPORT);
  assert.equal((await loadBranchStats(fakeFetch(200, { not: 'array' }))).sample, true);
  const ok = await loadBranchStats(fakeFetch(200, MOCK_BRANCHSTATS));
  assert.equal(ok.sample, false);
  const none = await loadOutcomes('2026-12-09', fakeFetch(404, {}));
  assert.equal(none.empty, true);
  const offline = await loadOutcomes('2026-12-09', async () => { throw new Error('offline'); });
  assert.equal(offline.sample, true);
  assert.equal(offline.data, null, '沒有該日範例時回 null，不顯示結果');
});

test('上一次預測的結果：只列 S1／S2，小結白話', () => {
  const day = {
    outcomes: [
      { code: '8234', strategy: 'S1', position: 'none', entered: true, netPct: -3.44, stopped: true },
      { code: '2471', strategy: 'S1', position: 'half', entered: true, netPct: 1.2, stopped: false },
      { code: '5314', strategy: 'S1', position: 'none', entered: false },
      { code: '1101', strategy: 'S2', position: 'full', entered: false },
      { code: '7717', strategy: 'NONE', position: 'none', entered: false },
    ],
  };
  const r = summarizeOutcomes(day);
  assert.deepEqual(r.rows.map((o) => o.code), ['2471', '5314', '8234', '1101']);
  assert.equal(r.others, 1);
  assert.equal(r.text, '4 檔做多／放空訊號（系統建議要做 2 檔），隔天進場 2 檔：賺 1、賠 1（其中停損 1）。');
  assert.equal(
    summarizeOutcomes({ outcomes: [{ code: '1', strategy: 'S1', position: 'none', entered: false }] }).text,
    '1 檔做多／放空訊號（系統建議要做 0 檔），隔天都沒有符合條件進場。',
  );
  assert.equal(summarizeOutcomes({ outcomes: [{ code: '1', strategy: 'NONE' }] }).text, '這天沒有做多或放空的訊號。');
  assert.equal(summarizeOutcomes(null).rows.length, 0);
});

test('長期警示：建議要做的做多長期為負且樣本夠才顯示', () => {
  const rep = (entered, avgNetPct, winRate = 37) => ({
    from: '2026-01-02',
    to: '2026-12-15',
    groups: { control: [{ key: 'S1_ACTIONABLE', segment: 'all', entered, avgNetPct, winRate }, { key: 'S1_ACTIONABLE', segment: 'live', entered: 5, avgNetPct: 2 }] },
  });
  const w = longRunWarning(rep(986, -0.41));
  assert.equal(w.title, '長期驗證：照著清單做是賠錢的');
  assert.match(w.text, /2026-01-02 到 2026-12-15/);
  assert.match(w.text, /進場 986 次/);
  assert.match(w.text, /平均每次賠 0\.41%（每投入 1 萬元約賠 41 元），只有 37% /);
  assert.equal(longRunWarning(rep(986, 0.12)), null, '轉正就不顯示');
  assert.equal(longRunWarning(rep(52, -1)), null, '樣本太少不顯示');
  assert.equal(longRunWarning(rep(986, null)), null);
  assert.equal(longRunWarning(null), null);
  assert.equal(longRunWarning(MOCK_REPORT), null, '範例報表只有 33 次進場');
});
