// src/validation/lib/summary.js
//
// 驗證中心：把三處各自的驗證（隔日沖報表、首頁觀察榜回測、趨勢標籤）整理成同一種格式。
// 只讀既有 API 的結果，不重算策略；缺資料寫 null，不補 0（見 docs/DATA_PRINCIPLES.md）。

/** 結論至少要有這麼多次進場（跟隔日沖報表的長期警示同一個門檻）。 */
export const MIN_SAMPLE = 100;

const r2 = (v) => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);

function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** 一串每次報酬（%）→ 次數、平均、中位數、賺的比例。 */
export function statsOf(xs) {
  const nums = (xs ?? []).filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (!nums.length) return { n: 0, avg: null, median: null, winRate: null };
  return {
    n: nums.length,
    avg: r2(nums.reduce((a, b) => a + b, 0) / nums.length),
    median: r2(median(nums)),
    winRate: r2((nums.filter((v) => v > 0).length / nums.length) * 100),
  };
}

/** 白話結論：樣本不足／長期賠錢／平均賺但多數次數賠（不穩定）／目前有賺。 */
export function verdictOf(row) {
  if (!row || !(row.n >= MIN_SAMPLE) || row.avg === null) {
    return { tone: 'muted', text: `次數還不夠（不到 ${MIN_SAMPLE} 次），先不下結論` };
  }
  if (row.avg < 0) return { tone: 'loss', text: '長期是賠錢的' };
  if (row.median !== null && row.median <= 0) return { tone: 'warn', text: '平均有賺，但多數次數是賠的（靠少數大賺撐起來）' };
  return { tone: 'win', text: '目前長期有賺' };
}

/** 平均每次 → 每投入 1 萬元大約賺賠多少元。 */
export function per10k(avgPct) {
  if (avgPct === null || avgPct === undefined) return null;
  return Math.round(avgPct * 100);
}

const FOUR_FACTOR_SERIES = [
  { id: 'ff-long', side: 'long', adv: false, name: '首頁觀察榜：做多，隔天開盤買、收盤賣' },
  { id: 'ff-long-adv', side: 'long', adv: true, name: '首頁觀察榜：做多，開盤後突破才買' },
  { id: 'ff-short', side: 'short', adv: false, name: '首頁觀察榜：放空，隔天開盤空、收盤補' },
  { id: 'ff-short-adv', side: 'short', adv: true, name: '首頁觀察榜：放空，開盤後跌破才空' },
];

function sideOf(backtest, side, adv) {
  const s = side === 'long' ? (backtest.long ?? backtest) : backtest.short;
  if (!s) return null;
  return adv ? s.adv ?? null : s;
}

/**
 * 首頁觀察榜（history-index）：每個訊號日的 tradeReturns（已扣手續費與當沖稅）彙總成整段與逐月。
 * @returns { rows: [...], monthly: { [id]: [{ month, n, avg, median, winRate }] } }
 */
export function fourFactorSummary(historyIndex) {
  const days = (historyIndex?.items ?? []).filter((it) => it?.backtest).sort((a, b) => a.date.localeCompare(b.date));
  const rows = [];
  const monthly = {};
  for (const def of FOUR_FACTOR_SERIES) {
    const all = [];
    const byMonth = new Map();
    let from = null;
    let to = null;
    for (const d of days) {
      const xs = sideOf(d.backtest, def.side, def.adv)?.tradeReturns ?? [];
      if (!xs.length) continue;
      from ??= d.date;
      to = d.date;
      all.push(...xs);
      const m = d.date.slice(0, 7);
      byMonth.set(m, [...(byMonth.get(m) ?? []), ...xs]);
    }
    if (!all.length) continue;
    rows.push({ id: def.id, group: 'fourFactor', name: def.name, from, to, ...statsOf(all), control: null });
    monthly[def.id] = [...byMonth.keys()].sort().map((month) => ({ month, ...statsOf(byMonth.get(month)) }));
  }
  return { rows, monthly };
}

const fromReport = (r) => ({ n: r?.entered ?? 0, avg: r?.avgNetPct ?? null, median: r?.medianNetPct ?? null, winRate: r?.winRate ?? null, stopped: r?.stopped ?? null });

/**
 * 隔日沖報表（nextday-data?type=report）：建議要做的 S1 做多 vs 對照組。
 * 舊報表沒有 medianNetPct／monthly 時寫 null，不補 0。
 */
export function nextdaySummary(report) {
  const ctrl = report?.groups?.control ?? [];
  const pick = (key) => ctrl.find((x) => x.key === key && (x.segment ?? 'all') === 'all');
  const control = pick('CONTROL');
  const rows = [];
  const actionable = pick('S1_ACTIONABLE');
  if (actionable) {
    rows.push({
      id: 'nd-actionable', group: 'nextday', name: '隔日沖：系統建議要做的做多', from: report.from, to: report.to,
      ...fromReport(actionable), control: control ? { name: '對照組', ...fromReport(control) } : null,
    });
  }
  if (control) {
    rows.push({ id: 'nd-control', group: 'nextday', name: '隔日沖：對照組（同條件隨便挑）', from: report.from, to: report.to, ...fromReport(control), control: null, reference: true });
  }
  const toMonthly = (list) => (Array.isArray(list) ? list.map((m) => ({ month: m.month, n: m.entered, avg: m.avgNetPct, median: m.medianNetPct ?? null, winRate: m.winRate })) : null);
  return {
    rows,
    monthly: { 'nd-actionable': toMonthly(report?.monthly?.S1_ACTIONABLE), 'nd-control': toMonthly(report?.monthly?.CONTROL) },
    costPct: report?.costPct ?? null,
    generatedAt: report?.generatedAt ?? null,
  };
}

const DIRECTION = { bullish: '偏多', weakening: '轉弱' };

/** 趨勢參考標籤：N 日後報酬（收盤對收盤、未扣成本，沒有對照組）。 */
export function trendSummary(report, horizon = 20) {
  return (report?.trend ?? []).map((t) => {
    const r = t[`r${horizon}`] ?? {};
    return { key: t.key, name: `${t.name}（${DIRECTION[t.direction] ?? t.direction}）`, direction: t.direction, count: t.count, n: r.n ?? 0, avg: r.avg ?? null, median: r.median ?? null };
  });
}

/** 最上面一句總結：可下結論的幾項裡，有幾項長期有賺。 */
export function headline(rows) {
  const judged = rows.filter((r) => !r.reference && r.n >= MIN_SAMPLE && r.avg !== null);
  if (!judged.length) return null;
  const winning = judged.filter((r) => verdictOf(r).tone === 'win');
  return {
    judged: judged.length,
    winning: winning.length,
    text: winning.length
      ? `可以下結論的 ${judged.length} 項預測裡，有 ${winning.length} 項長期有賺。`
      : `可以下結論的 ${judged.length} 項預測，扣掉成本後長期都沒有賺錢。清單請當成觀察和學習用，不要當成買賣建議。`,
  };
}

/** 把多個系列的逐月資料併成圖表用的列：[{ month, values: { [id]: avg|null } }] */
export function mergeMonthly(seriesMonthly) {
  const months = [...new Set(Object.values(seriesMonthly).flatMap((list) => (list ?? []).map((m) => m.month)))].sort();
  return months.map((month) => ({
    month,
    values: Object.fromEntries(Object.entries(seriesMonthly).map(([id, list]) => {
      const m = (list ?? []).find((x) => x.month === month);
      return [id, m ? { avg: m.avg, n: m.n } : null];
    })),
  }));
}

/** 百分比顯示：+0.37%、−0.41%（用真正的減號），null 顯示 —。 */
export function fmtPct(v, digits = 2) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const s = Math.abs(v).toFixed(digits);
  if (Number(s) === 0) return `0.${'0'.repeat(digits)}%`;
  return `${v > 0 ? '+' : '−'}${s}%`;
}

export function fmtYuan(v) {
  if (v === null || v === undefined) return '—';
  if (v === 0) return '0 元';
  return `${v > 0 ? '賺' : '賠'} ${Math.abs(v).toLocaleString('en-US')} 元`;
}
