// netlify/functions/nextday-data.mjs
//
// 隔日沖模組資料讀取（唯讀）。
//   GET /.netlify/functions/nextday-data                     → 已收集日期索引
//   GET /.netlify/functions/nextday-data?date=2026-12-11     → 當日收集狀態
//   GET ...?date=2026-12-11&type=market|stocks|branches      → 當日資料
//   GET ...?date=2026-12-11&type=stocks&code=2344            → 單一個股（抽查用）
//   GET ...?date=2026-12-11&type=signals                     → 當日訊號（M2，格式見 docs/nextday/SIGNAL_SCHEMA.md）
//   GET ...?type=config                                       → 目前參數（config/nextday.json）
//   GET ...?date=2026-12-10&type=outcomes                    → 訊號日的 T+1 結果（M3）
//   GET ...?type=report                                       → 驗證報表（M3）
//   GET ...?type=branchstats                                  → 觀察分點的回吐率（最新訊號日）
//   GET ...?date=2026-12-11&type=scores&codes=2330,2454      → 指定個股的承接力／倒貨壓力／當沖風險（清單上的用原訊號，
//                                                               其他用同一套條件自選試算；最多 40 檔，只讀）

import { keys, nextdayStore } from './lib/nextday/store.mjs';
import { jsonResponse } from './lib/http.mjs';
import { loadPredictContext, predictStock } from './lib/nextday/predict.mjs';
import nextdayConfig from '../../config/nextday.json' with { type: 'json' };
import branchesConfig from '../../config/branches.json' with { type: 'json' };

const MAX_SCORE_CODES = 40;

/** 給觀察分點頁的精簡分數（不帶因子明細）。 */
export function scoreSummary(code, pred) {
  if (!pred?.available) return { code, available: false, reason: pred?.reason ?? '沒有資料' };
  const s = pred.signal;
  return {
    code, available: true, onList: pred.onList, computed: pred.computed,
    label: s.label, strategy: s.strategy, position: s.position,
    support: s.support, pressure: s.pressure, risk: s.risk, riskLevel: s.riskLevel,
    flags: s.flags,
  };
}

const TYPES = new Set(['status', 'market', 'stocks', 'branches', 'signals', 'outcomes']);

export default async (req) => {
  const url = new URL(req.url);
  const date = url.searchParams.get('date');
  const type = url.searchParams.get('type') || 'status';
  const code = url.searchParams.get('code');
  if (type === 'config') return jsonResponse(nextdayConfig);
  const store = nextdayStore();
  if (type === 'report') {
    const report = await store.get(keys.report, { type: 'json' });
    return report ? jsonResponse(report) : jsonResponse({ error: '尚無報表' }, 404);
  }
  if (type === 'branchstats') {
    const index = (await store.get(keys.index, { type: 'json' })) || { dates: {} };
    const latest = Object.entries(index.dates).filter(([, v]) => v.signals).map(([d]) => d).sort().at(-1);
    const day = latest ? await store.get(keys.signals(latest), { type: 'json' }) : null;
    return jsonResponse(
      branchesConfig.branches.map((b) => ({
        branchId: b.b, brokerId: b.a, name: b.name, enabled: b.enabled !== false, asOf: latest ?? null,
        ...(day?.replay?.[b.b] ?? { rate: null, median: null, samples: 0, missing: 0, supplemented: 0, flags: ['尚無資料'] }),
      })),
    );
  }

  if (!date) {
    const index = (await store.get(keys.index, { type: 'json' })) || { dates: {} };
    return jsonResponse(index);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return jsonResponse({ error: 'date 格式需為 YYYY-MM-DD' }, 400);
  if (type === 'scores') {
    const codes = [...new Set((url.searchParams.get('codes') ?? '').split(',').map((c) => c.trim()).filter((c) => /^[0-9A-Z]{4,6}$/.test(c)))];
    if (!codes.length || codes.length > MAX_SCORE_CODES) return jsonResponse({ error: `codes 需為 1～${MAX_SCORE_CODES} 個股票代號，以逗號分隔` }, 400);
    const index = (await store.get(keys.index, { type: 'json' })) || { dates: {} };
    const ctx = await loadPredictContext(store, index, date, codes);
    if (!ctx) return jsonResponse({ error: `${date} 沒有個股資料` }, 404);
    return jsonResponse(codes.map((c) => scoreSummary(c, predictStock(c, ctx, nextdayConfig))));
  }
  if (!TYPES.has(type)) return jsonResponse({ error: `type 需為 ${[...TYPES].join('/')}` }, 400);

  const value = await store.get(keys[type](date), { type: 'json' });
  if (value === null) return jsonResponse({ error: `${date} 沒有 ${type} 資料` }, 404);
  if (type === 'branches' && Array.isArray(value)) {
    // 分點列補上當天收盤價（畫面要顯示股價，並用來換算只有張數或只有金額的那一項）
    const stocks = (await store.get(keys.stocks(date), { type: 'json' })) || [];
    const close = new Map(stocks.map((s) => [s.code, s.close ?? null]));
    const rows = value.map((r) => ({ ...r, close: close.get(r.code) ?? null }));
    return jsonResponse(code ? rows.filter((r) => r.code === code) : rows);
  }
  if (code && Array.isArray(value)) return jsonResponse(value.filter((r) => r.code === code));
  return jsonResponse(value);
};
