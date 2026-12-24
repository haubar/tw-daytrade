// 範例資料必須完全符合 docs/nextday/SIGNAL_SCHEMA.md，清單頁才能無痛切到真實端點。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOCK_CONFIG, MOCK_DAYS, MOCK_INDEX, mockDay } from '../../src/nextday/mock/index.js';
import { loadIndex, loadSignals } from '../../src/nextday/lib/api.js';

const DAY_KEYS = [
  'date', 'tradeDate', 'configVersion', 'computedAt', 'historical', 'market', 'sectors', 'excluded', 'replay', 'signals', 'dataQuality',
];
const OPTIONAL_DAY_KEYS = ['filledAt'];
const SIGNAL_KEYS = [
  'code', 'name', 'market', 'industry', 'hotSectors', 'strategy', 'label', 'pressure', 'support', 'risk', 'riskLevel',
  'position', 'close', 'changePct', 'volumeLots', 'factors', 'branches', 'entry', 'flags', 'trendTags', 'fubonUrl', 'backfilled',
];
const OPTIONAL_SIGNAL_KEYS = ['updatedAt'];
const FACTOR_KEYS = ['key', 'label', 'value', 'display', 'score', 'max', 'missing'];

test('範例資料欄位與列舉值符合 SIGNAL_SCHEMA', () => {
  for (const day of Object.values(MOCK_DAYS)) {
    assert.deepEqual(Object.keys(day).filter((k) => !OPTIONAL_DAY_KEYS.includes(k)).sort(), [...DAY_KEYS].sort());
    assert.ok(['bearish', 'neutral', 'bullish'].includes(day.market.state));
    assert.ok(Array.isArray(day.market.reasons) && day.market.reasons.length > 0);
    for (const sec of day.sectors) assert.ok(Number.isInteger(sec.stocks) && sec.count <= sec.stocks);
    for (const e of day.excluded) assert.deepEqual(Object.keys(e).sort(), ['code', 'name', 'reason']);
    for (const r of Object.values(day.replay)) assert.deepEqual(Object.keys(r).sort(), ['flags', 'mean', 'median', 'missing', 'rate', 'samples', 'supplemented']);
    for (const s of day.signals) {
      assert.deepEqual(Object.keys(s).filter((k) => !OPTIONAL_SIGNAL_KEYS.includes(k)).sort(), [...SIGNAL_KEYS].sort(), s.code);
      // updatedAt 與「更新」旗標一起出現；重算後不再帶「資料不足」
      assert.equal('updatedAt' in s, s.flags.includes('更新'), s.code);
      if (s.updatedAt) assert.ok(!s.flags.includes('資料不足'), s.code);
      assert.ok(['S1', 'S2', 'NONE'].includes(s.strategy));
      assert.ok(['偏多觀察', '倒貨風險高', '多空拉鋸', '無優勢'].includes(s.label));
      assert.ok(['low', 'medium', 'high'].includes(s.riskLevel));
      assert.ok(['full', 'half', 'none'].includes(s.position));
      assert.ok(['TWSE', 'TPEx'].includes(s.market));
      for (const k of ['pressure', 'support', 'risk']) {
        assert.ok(s[k] >= 0 && s[k] <= 100, `${s.code} ${k}=${s[k]}`);
        for (const f of s.factors[k]) {
          assert.deepEqual(Object.keys(f).filter((x) => x !== 'note').sort(), [...FACTOR_KEYS].sort());
          if (f.missing) assert.equal(f.score, null);
        }
      }
      if (s.strategy === 'NONE') {
        assert.equal(s.position, 'none');
        assert.equal(s.entry, null);
      }
      if (s.strategy === 'S1' && day.market.state === 'bearish') assert.equal(s.position, 'none', `${s.code} 做多＋偏空`);
      const riskKeys = s.factors.risk.map((x) => x.key);
      if (s.strategy === 'S1') assert.ok(!riskKeys.includes('shortSqueeze'), `${s.code} 做多不應有 shortSqueeze`);
      if (s.strategy === 'S2') assert.ok(!riskKeys.includes('marketBearish'), `${s.code} 放空不應有 marketBearish`);
      if (s.entry) {
        assert.equal(typeof s.entry.skipIfOpenAbovePct, 'number');
        assert.ok(s.entry.limitUpPrice > s.close, `${s.code} 漲停價應高於收盤`);
      }
      if (s.riskLevel === 'high') assert.equal(s.position, 'none', `${s.code} 風險高應為 none`);
      if (s.riskLevel === 'medium') assert.notEqual(s.position, 'full', `${s.code} 風險中不可為 full`);
      assert.match(s.fubonUrl, /^https:\/\/fubon-ebrokerdj\.fbs\.com\.tw\//);
    }
  }
});

test('範例資料涵蓋高風險、S2、NONE、缺值', () => {
  const all = Object.values(MOCK_DAYS).flatMap((d) => d.signals);
  assert.ok(all.some((s) => s.riskLevel === 'high'));
  assert.ok(all.some((s) => s.strategy === 'S2'));
  assert.ok(all.some((s) => s.strategy === 'NONE'));
  assert.ok(all.some((s) => s.factors.support.some((f) => f.missing)));
  assert.ok(all.some((s) => Object.values(s.factors).flat().some((f) => f.note)));
  assert.ok(Object.values(MOCK_DAYS).some((d) => d.excluded.length > 0));
  assert.ok(Object.values(MOCK_DAYS).some((d) => d.filledAt));
  assert.equal(Object.keys(MOCK_INDEX.dates).length, Object.keys(MOCK_DAYS).length);
  assert.equal(mockDay('1999-01-01').date, '2026-12-11');
});

const fakeFetch = (status, body) => async () => ({ status, ok: status >= 200 && status < 300, json: async () => body });

test('loadSignals：404 → 此日尚無訊號，不改用範例', async () => {
  const r = await loadSignals('2026-12-09', fakeFetch(404, { error: 'x' }));
  assert.deepEqual(r, { day: null, empty: true, sample: false });
});

test('loadSignals：端點出錯或連不上 → 範例資料', async () => {
  const r400 = await loadSignals('2026-12-10', fakeFetch(400, { error: 'type' }));
  assert.equal(r400.sample, true);
  assert.equal(r400.day.date, '2026-12-10');
  const rNet = await loadSignals('2026-12-10', async () => { throw new Error('offline'); });
  assert.equal(rNet.sample, true);
});

test('loadSignals／loadIndex：正常回應', async () => {
  const day = MOCK_DAYS['2026-12-10'];
  const r = await loadSignals('2026-12-10', fakeFetch(200, day));
  assert.equal(r.sample, false);
  assert.equal(r.day, day);
  const ir = await loadIndex(fakeFetch(200, { dates: {} }));
  assert.equal(ir.sample, false);
  const bad = await loadIndex(fakeFetch(500, null));
  assert.equal(bad.sample, true);
});

test('範例：放空壓力 50–69 標「試行門檻」，70 以上不標', () => {
  const { pressureHigh, s2PressureMin } = MOCK_CONFIG.labels;
  const s2 = Object.values(MOCK_DAYS).flatMap((d) => d.signals).filter((s) => s.strategy === 'S2');
  assert.ok(s2.some((s) => s.flags.includes('試行門檻')), '至少一檔試行門檻');
  for (const s of s2) {
    assert.ok(s.pressure >= s2PressureMin, `${s.code} 壓力應 ≥ ${s2PressureMin}`);
    assert.equal(s.flags.includes('試行門檻'), s.pressure < pressureHigh, s.code);
  }
  for (const s of Object.values(MOCK_DAYS).flatMap((d) => d.signals).filter((x) => x.strategy !== 'S2')) {
    assert.ok(!s.flags.includes('試行門檻'), s.code);
  }
});

test('範例至少有一檔 20:45 更新過的訊號', () => {
  const updated = Object.values(MOCK_DAYS).flatMap((d) => d.signals).filter((s) => s.updatedAt);
  assert.ok(updated.length >= 1);
});
