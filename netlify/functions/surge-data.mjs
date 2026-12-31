// netlify/functions/surge-data.mjs
//
// 飆股頁資料讀取（唯讀）。
//   GET /.netlify/functions/surge-data                 → { dates, latest, updatedAt }
//   GET /.netlify/functions/surge-data?date=2026-12-31 → 當天清單（格式見 lib/surge/scan.mjs scanDay）
//   GET /.netlify/functions/surge-data?type=track      → 最近 30 個訊號日的後續表現（buildTrack）

import { nextdayStore } from './lib/nextday/store.mjs';
import { surgeKeys } from './lib/surge/run.mjs';
import { jsonResponse } from './lib/http.mjs';

export default async (req) => {
  const url = new URL(req.url);
  const date = url.searchParams.get('date');
  const type = url.searchParams.get('type');
  const store = nextdayStore();
  if (type === 'track') {
    const v = await store.get(surgeKeys.track, { type: 'json' });
    return v ? jsonResponse(v) : jsonResponse({ error: '尚無追蹤資料' }, 404);
  }
  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return jsonResponse({ error: 'date 格式需為 YYYY-MM-DD' }, 400);
    const v = await store.get(surgeKeys.day(date), { type: 'json' });
    return v ? jsonResponse(v) : jsonResponse({ error: `${date} 沒有飆股清單` }, 404);
  }
  const v = await store.get(surgeKeys.index, { type: 'json' });
  return jsonResponse(v || { dates: [], latest: null, updatedAt: null });
};
