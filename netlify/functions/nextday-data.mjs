// netlify/functions/nextday-data.mjs
//
// 隔日沖模組資料讀取（唯讀）。
//   GET /.netlify/functions/nextday-data                     → 已收集日期索引
//   GET /.netlify/functions/nextday-data?date=2026-12-11     → 當日收集狀態
//   GET ...?date=2026-12-11&type=market|stocks|branches      → 當日資料
//   GET ...?date=2026-12-11&type=stocks&code=2344            → 單一個股（抽查用）
//   GET ...?date=2026-12-11&type=signals                     → 當日訊號（M2，格式見 docs/nextday/SIGNAL_SCHEMA.md）
//   GET ...?type=config                                       → 目前參數（config/nextday.json）

import { keys, nextdayStore } from './lib/nextday/store.mjs';
import { jsonResponse } from './lib/http.mjs';
import nextdayConfig from '../../config/nextday.json' with { type: 'json' };

const TYPES = new Set(['status', 'market', 'stocks', 'branches', 'signals']);

export default async (req) => {
  const url = new URL(req.url);
  const date = url.searchParams.get('date');
  const type = url.searchParams.get('type') || 'status';
  const code = url.searchParams.get('code');
  if (type === 'config') return jsonResponse(nextdayConfig);
  const store = nextdayStore();

  if (!date) {
    const index = (await store.get(keys.index, { type: 'json' })) || { dates: {} };
    return jsonResponse(index);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return jsonResponse({ error: 'date 格式需為 YYYY-MM-DD' }, 400);
  if (!TYPES.has(type)) return jsonResponse({ error: `type 需為 ${[...TYPES].join('/')}` }, 400);

  const value = await store.get(keys[type](date), { type: 'json' });
  if (value === null) return jsonResponse({ error: `${date} 沒有 ${type} 資料` }, 404);
  if (code && Array.isArray(value)) return jsonResponse(value.filter((r) => r.code === code));
  return jsonResponse(value);
};
