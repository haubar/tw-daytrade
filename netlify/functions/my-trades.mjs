// netlify/functions/my-trades.mjs
//
// 我的交易比對：POST { date: 'YYYY-MM-DD', text: 成交回報文字, feeDiscount?: 0.28 }
// 把使用者這次貼上的成交，跟前一晚的隔日沖清單與系統規則比較後回傳。
// 2026-12-25 克拉克決定：只分析、不保存——不寫入 Blobs、不記錄貼上的內容。

import { jsonResponse } from './lib/http.mjs';
import { rejectCrossSite } from './lib/origin-guard.mjs';
import { MAX_TEXT_LENGTH, analyzeTrades } from './lib/mytrades.mjs';
import { computeOutcome } from './lib/nextday/outcome.mjs';
import { keys, nextdayStore } from './lib/nextday/store.mjs';
import nextdayConfig from '../../config/nextday.json' with { type: 'json' };

export default async (req) => {
  if (req.method !== 'POST') return jsonResponse({ error: '請用 POST' }, 405);
  const blocked = rejectCrossSite(req);
  if (blocked) return blocked;
  let body;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: '格式錯誤' }, 400);
  }
  const { date, text, feeDiscount } = body ?? {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return jsonResponse({ error: '日期格式需為 YYYY-MM-DD' }, 400);
  if (typeof text !== 'string' || !text.trim()) return jsonResponse({ error: '請貼上成交回報' }, 400);
  if (text.length > MAX_TEXT_LENGTH) return jsonResponse({ error: '貼上的內容太長' }, 413);
  try {
    const result = await analyzeTrades({ date, text, feeDiscount: Number(feeDiscount) }, { store: nextdayStore(), config: nextdayConfig, computeOutcome, keys });
    return jsonResponse(result);
  } catch (e) {
    // 不把貼上的內容寫進錯誤訊息或紀錄
    return jsonResponse({ error: `分析失敗：${e?.message ?? '未知錯誤'}` }, 500);
  }
};
