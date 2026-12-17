// src/nextday/lib/outcome.js
// T+1 結果與驗證報表的整理與白話文字（純函式）。格式見 SIGNAL_SCHEMA「M3：結果與報表」。
// 設計原則：不是股市老手也看得懂——每個數字都配一句白話，百分比附 10 萬元換算。

import { MARKET_STATE, RISK_LEVEL } from './format.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const abs2 = (v) => Math.abs(v).toFixed(2);

export const CAPITAL = 100000;

/** 報酬 % → 以 10 萬元換算的金額（元，四捨五入到 10 元）。 */
export function perCapital(pct, capital = CAPITAL) {
  if (!isNum(pct)) return null;
  return Math.round((pct / 100) * capital / 10) * 10;
}

export function fmtYuan(v) {
  if (!isNum(v)) return '—';
  const s = Math.abs(v).toLocaleString('en-US');
  return v > 0 ? `+${s} 元` : v < 0 ? `−${s} 元` : '0 元';
}

const SKIP_PLAIN = {
  開盤不在進場區間: '開盤價不在設定的範圍',
  '開盤超過 +6%': '開盤漲太多（超過 6%）',
  'T+1 無行情': '隔天沒有交易',
  '非 S1／S2': '這檔不建議操作，只記錄走勢',
};

export function plainSkipReason(reason) {
  return SKIP_PLAIN[reason] ?? reason ?? '原因不明';
}

/**
 * 卡片上的 T+1 結果徽章。tone：win（賺）、loss（賠）、stop（停損）、skip（沒進場）。
 * 沒有結果回 null。
 */
export function outcomeBadge(o) {
  if (!o) return null;
  if (!o.entered) return { tone: 'skip', text: `隔天：沒進場（${plainSkipReason(o.skipReason)}）` };
  if (!isNum(o.netPct)) return { tone: 'skip', text: '隔天：已進場，報酬資料不足' };
  if (o.stopped) return { tone: 'stop', text: `隔天：停損，賠 ${abs2(o.netPct)}%` };
  if (o.netPct > 0) return { tone: 'win', text: `隔天：進場，賺 ${abs2(o.netPct)}%` };
  if (o.netPct < 0) return { tone: 'loss', text: `隔天：進場，賠 ${abs2(o.netPct)}%` };
  return { tone: 'loss', text: '隔天：進場，扣成本後打平' };
}

/** OutcomeDay → Map(code → outcome)，只取 outcomes（不含對照組）。 */
export function outcomeMap(day) {
  const m = new Map();
  for (const o of day?.outcomes ?? []) m.set(o.code, o);
  return m;
}

const isTraded = (o) => o?.strategy === 'S1' || o?.strategy === 'S2';

/**
 * 「上一次預測的結果」：只看 S1／S2，回傳要列出的結果（S1 在前、同策略依代號）與一句白話小結。
 * 賺＝扣成本後 > 0；打平算賠（與結果徽章一致）。
 */
export function summarizeOutcomes(day) {
  const rows = (day?.outcomes ?? [])
    .filter(isTraded)
    .sort((a, b) => a.strategy.localeCompare(b.strategy) || String(a.code).localeCompare(String(b.code)));
  const entered = rows.filter((o) => o.entered && isNum(o.netPct));
  const wins = entered.filter((o) => o.netPct > 0).length;
  const stopped = entered.filter((o) => o.stopped).length;
  const actionable = rows.filter((o) => o.position && o.position !== 'none').length;
  const others = (day?.outcomes ?? []).length - rows.length;
  let text;
  if (!rows.length) text = '這天沒有做多或放空的訊號。';
  else {
    text = `${rows.length} 檔做多／放空訊號（系統建議要做 ${actionable} 檔）`;
    if (!entered.length) text += '，隔天都沒有符合條件進場。';
    else {
      text += `，隔天進場 ${entered.length} 檔：賺 ${wins}、賠 ${entered.length - wins}`;
      text += stopped ? `（其中停損 ${stopped}）。` : '。';
    }
  }
  return { rows, entered: entered.length, wins, losses: entered.length - wins, stopped, actionable, others, text };
}

// ---- 報表 ----

// 第一個分頁是預設：2026-12-14 決定以「建議要做的 S1」對對照組為主要比較
/** 長期警示至少要這麼多次進場才顯示，避免樣本太少時誤導。 */
export const WARNING_MIN_ENTERED = 100;

/**
 * 長期成績警示：「建議要做的 S1 做多」全部期間扣成本後平均為負、且進場次數夠多時回傳白話說明，否則回傳 null。
 * 數字都從報表讀，報表更新後警示跟著變；轉正就自動消失。
 */
export function longRunWarning(report, minEntered = WARNING_MIN_ENTERED) {
  const r = (report?.groups?.control ?? []).find((x) => x.key === 'S1_ACTIONABLE' && segOf(x) === 'all');
  if (!r || !(r.entered >= minEntered) || r.avgNetPct === null || r.avgNetPct === undefined || r.avgNetPct >= 0) return null;
  const avg = Math.abs(r.avgNetPct).toFixed(2);
  const lossPer10k = Math.round(Math.abs(r.avgNetPct) * 100);
  return {
    title: '長期驗證：照著清單做是賠錢的',
    text:
      `${report.from} 到 ${report.to}，系統「建議要做的做多」實際進場 ${r.entered.toLocaleString('en-US')} 次，` +
      `扣掉手續費和稅後平均每次賠 ${avg}%（每投入 1 萬元約賠 ${lossPer10k} 元），只有 ${r.winRate}% 的次數是賺的。` +
      '這份清單請當成觀察和學習用，不要當成買賣建議。',
  };
}

export const GROUP_TABS = [
  { id: 'control', label: '建議要做的做多 vs 對照組' },
  { id: 'position', label: '依部位建議' },
  { id: 'strategy', label: '依策略' },
  { id: 'marketState', label: '依大盤狀態' },
  { id: 'riskLevel', label: '依風險等級' },
  { id: 'label', label: '依標籤' },
  { id: 'trend', label: '趨勢參考' }, // M4：資料在 report.trend，格式與其他分組不同
];

export const SEGMENTS = [
  { id: 'all', label: '全部' },
  { id: 'live', label: '即時' },
  { id: 'historical', label: '歷史重建' },
];

const KEY_ORDER = {
  strategy: ['S1', 'S2', 'NONE', 'CONTROL'],
  marketState: ['bullish', 'neutral', 'bearish'],
  riskLevel: ['low', 'medium', 'high'],
  position: ['full', 'half', 'none'],
  label: ['偏多觀察', '倒貨風險高', '多空拉鋸', '無優勢'],
  // 2026-12-14 克拉克決定：以「建議要做的 S1」對對照組為主要比較，全部 S1 放最後當參考
  control: ['S1_ACTIONABLE', 'CONTROL', 'S1'],
};

/** 對照組分頁中，只當參考、不是主要比較的列。 */
export const SECONDARY_KEYS = { control: ['S1'] };

export function isSecondaryRow(groupId, key) {
  return (SECONDARY_KEYS[groupId] ?? []).includes(key);
}

const POSITION_PLAIN = { full: '全倉（照正常金額做）', half: '半倉（只用一半金額）', none: '不做（系統建議跳過）' };

const STRATEGY_LABEL = { S1: 'S1 做多', S2: 'S2 放空', NONE: '不操作（多空拉鋸／無優勢）', CONTROL: '對照組' };
const CONTROL_LABEL = { S1_ACTIONABLE: '建議要做的 S1 做多', S1: '全部 S1 做多（含系統建議不做的）', CONTROL: '對照組' };

export function groupKeyLabel(groupId, key) {
  if (groupId === 'control') return CONTROL_LABEL[key] ?? STRATEGY_LABEL[key] ?? key;
  if (groupId === 'strategy') return STRATEGY_LABEL[key] ?? key;
  if (groupId === 'position') return POSITION_PLAIN[key] ?? key;
  if (groupId === 'marketState') return `大盤${MARKET_STATE[key]?.label ?? key}`;
  if (groupId === 'riskLevel') return `風險${RISK_LEVEL[key] ?? key}`;
  return key;
}

const segOf = (row) => row?.segment ?? 'all';

/** 報表中有資料（count > 0）的範圍，依 SEGMENTS 順序。 */
export function availableSegments(report) {
  const has = new Set();
  for (const rows of Object.values(report?.groups ?? {})) {
    for (const r of rows ?? []) if ((r.count ?? 0) > 0) has.add(segOf(r));
  }
  return SEGMENTS.filter((s) => has.has(s.id));
}

/** 指定分組與範圍的列，依固定順序（未知的 key 排後面，依字母）。 */
export function rowsFor(report, groupId, segment) {
  const order = KEY_ORDER[groupId] ?? [];
  const rank = (k) => (order.includes(k) ? order.indexOf(k) : order.length);
  return (report?.groups?.[groupId] ?? [])
    .filter((r) => segOf(r) === segment)
    .sort((a, b) => rank(a.key) - rank(b.key) || String(a.key).localeCompare(String(b.key)));
}

export function isSampleShort(row) {
  return row?.sample === '不足';
}

/** 一句白話結論。 */
export function describeRow(row, groupId) {
  const name = groupKeyLabel(groupId, row.key);
  if (!row.count) return `${name}：這段期間沒有資料。`;
  if (!row.entered) return `${name}：共 ${row.count} 檔，隔天都沒有符合條件進場。`;
  const parts = [`${name}：${row.count} 檔中，隔天進場 ${row.entered} 次，其中 ${row.wins ?? 0} 次賺錢`];
  if (isNum(row.winRate)) parts[0] += `（${row.winRate.toFixed(0)}%）`;
  if (isNum(row.stopped) && row.stopped > 0) parts[0] += `，${row.stopped} 次停損出場`;
  if (isNum(row.avgNetPct)) {
    const verb = row.avgNetPct > 0 ? '賺' : row.avgNetPct < 0 ? '賠' : '打平';
    const amt = row.avgNetPct === 0 ? '' : ` ${abs2(row.avgNetPct)}%`;
    parts.push(`平均每次${verb}${amt}（已扣手續費和稅），以 10 萬元換算約 ${fmtYuan(perCapital(row.avgNetPct))}`);
  }
  // 「最慘一次」也用賺／賠／打平寫，不用正負號，避免把虧損讀成賺錢
  if (isNum(row.maxLossPct)) {
    if (row.maxLossPct < 0) parts.push(`最慘一次賠 ${abs2(row.maxLossPct)}%`);
    else if (row.maxLossPct > 0) parts.push(`最慘一次也賺 ${abs2(row.maxLossPct)}%`);
    else parts.push('最慘一次打平');
  }
  return `${parts.join('；')}。`;
}

/**
 * 分點一句說明。rate 依設定檔 pressure.replay.aggregate 是平均（mean）或中位數（median）；
 * 紀錄不足（flags 含「樣本不足」）時 rate 是設定檔的預設值。
 */
export function describeBranch(b, aggregate = 'mean') {
  if (!b?.samples) return '還沒有足夠的紀錄，無法估計。';
  if (!isNum(b.rate)) return `有 ${b.samples} 次紀錄，但回吐率無法計算。`;
  const pct = Math.round(b.rate * 100);
  if (b.flags?.includes('樣本不足')) return `只有 ${b.samples} 次紀錄，還不夠判斷，暫時用預設值 ${pct}% 計算。`;
  if (aggregate === 'median') return `過去 ${b.samples} 次大買之後，隔天通常賣掉約 ${pct}%（取中間值，不受極端值影響）。`;
  return `過去 ${b.samples} 次大買之後，隔天平均賣掉約 ${pct}%。`;
}

/** 回吐率欄位名稱，跟著設定檔的計算方式。 */
export function replayRateLabel(aggregate = 'mean') {
  return aggregate === 'median' ? '回吐率（隔天賣掉的比例，中間值）' : '回吐率（隔天賣掉的比例，平均）';
}

/**
 * 資料備註整理：把「代號 項目：原因」這類逐檔備註依「項目：原因」合併，
 * 例如 5 筆「xxxx 集中度：超過時限，未抓取」→「集中度：超過時限，未抓取（5 檔：3305、6285…）」。
 */
export function summarizeNotes(notes) {
  const groups = new Map();
  const other = [];
  for (const n of notes ?? []) {
    const m = /^(\d{4,6}[A-Z]?)\s+(.+)$/.exec(String(n));
    if (!m) {
      other.push(String(n));
      continue;
    }
    if (!groups.has(m[2])) groups.set(m[2], []);
    groups.get(m[2]).push(m[1]);
  }
  const merged = [...groups.entries()].map(([what, codes]) => {
    const shown = codes.slice(0, 5).join('、');
    return `${what}（${codes.length} 檔：${shown}${codes.length > 5 ? '…' : ''}）`;
  });
  return [...other, ...merged];
}
