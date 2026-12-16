import { getBacktestIndex, getBacktestResultByDate } from './lib/backtest-storage.mjs';
import { getLatestScan } from './lib/storage.mjs';
import { getSharedWatchlist } from './lib/watchlist.mjs';
import { buildStockDetail } from './lib/stock-detail.mjs';
import { getStockPointHistory } from './lib/stock-point.mjs';
import { getMonthlyRevenue } from './lib/monthly-revenue.mjs';
import { errorResponse, jsonResponse } from './lib/http.mjs';

const clampInt = (raw, fallback, min, max) => {
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(Math.max(value, min), max);
};

export default async (req) => {
  try {
    const url = new URL(req.url);
    const code = String(url.searchParams.get('code') ?? '').trim().toUpperCase();
    if (!/^\d{4,6}$/.test(code)) return jsonResponse({ error: '請提供 4 到 6 碼股票代碼' }, 400);

    const days = clampInt(url.searchParams.get('days'), 60, 1, 260);
    const [latestScan, sharedWatchlist, index, stockPoint] = await Promise.all([
      getLatestScan(),
      getSharedWatchlist(),
      getBacktestIndex(),
      getStockPointHistory(code),
    ]);
    const dates = index.slice().sort((a, b) => String(b).localeCompare(String(a))).slice(0, days);
    const sharedItem = sharedWatchlist.items.find((item) => item.code === code) ?? null;
    // 月營收：官方 openapi，每個市場逾時 5 秒（Netlify 函式預設 10 秒上限）；失敗回 status 'unknown'，不影響其他欄位。
    const [results, monthlyRevenue] = await Promise.all([
      Promise.all(dates.map((date) => getBacktestResultByDate(date))),
      getMonthlyRevenue(code, sharedItem?.market ?? null),
    ]);

    return jsonResponse(buildStockDetail({
      code,
      latestScan,
      sharedItem,
      results,
      stockPoint,
      monthlyRevenue,
      daysRequested: days,
    }));
  } catch (error) {
    return errorResponse(error);
  }
};
