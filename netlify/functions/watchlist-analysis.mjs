// netlify/functions/watchlist-analysis.mjs
//
// 自選股白話分析（唯讀）。資料來自隔日沖模組每天收集的全市場資料。
//   GET /.netlify/functions/watchlist-analysis?codes=2330,2603   （最多 30 檔）
// 回傳格式見 netlify/functions/lib/nextday/watch.mjs 與 docs/nextday/SIGNAL_SCHEMA.md「自選股分析」。

import { nextdayStore } from './lib/nextday/store.mjs';
import { loadWatchAnalysis } from './lib/nextday/watch.mjs';
import { errorResponse, jsonResponse } from './lib/http.mjs';
import nextdayConfig from '../../config/nextday.json' with { type: 'json' };

export default async (req) => {
  try {
    const url = new URL(req.url);
    const codes = [...new Set(String(url.searchParams.get('codes') ?? '').split(',').map((c) => c.trim().toUpperCase()).filter(Boolean))];
    if (!codes.length) return jsonResponse({ error: '請提供 codes，例如 codes=2330,2603' }, 400);
    if (codes.length > 30) return jsonResponse({ error: '一次最多 30 檔' }, 400);
    if (codes.some((c) => !/^\d{4,6}[A-Z]?$/.test(c))) return jsonResponse({ error: '股票代碼格式不正確' }, 400);
    return jsonResponse(await loadWatchAnalysis(codes, { store: nextdayStore(), config: nextdayConfig }));
  } catch (error) {
    return errorResponse(error);
  }
};
