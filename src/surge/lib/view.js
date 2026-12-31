// 飆股頁（波段）的純函式：把 surge-data 的欄位轉成畫面上的白話文字。不碰 DOM，方便用 node --test 測。

const NUM = ['', '①', '②', '③', '④', '⑤'];

/** 條件編號圈字：1 → ① */
export const circled = (no) => NUM[no] ?? String(no);

/** 把 config.conditions 轉成 { id: { no, name, rule, mark } } */
export function conditionMap(conditions = []) {
  const m = {};
  for (const c of conditions) m[c.id] = { ...c, mark: circled(c.no) };
  return m;
}

/** 百分比：+1.23%／−1.23%（用真正的減號）；null → — */
export function fmtPct(v, digits = 2) {
  if (v == null || !Number.isFinite(v)) return '—';
  const r = Number(v.toFixed(digits));
  if (r === 0) return `${(0).toFixed(digits)}%`;
  return `${r > 0 ? '+' : '−'}${Math.abs(r).toFixed(digits)}%`;
}

/** 價格：最多兩位小數、千分位 */
export function fmtPrice(v) {
  if (v == null || !Number.isFinite(v)) return '—';
  return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

/** 漲跌顏色 class（台股：漲紅跌綠） */
export const tone = (v) => (v == null || !Number.isFinite(v) || v === 0 ? '' : v > 0 ? 'is-up' : 'is-down');

/** 成交量（股）→ 張，千分位 */
export const fmtLots = (shares) => (shares == null ? '—' : Math.round(shares / 1000).toLocaleString('en-US'));

/** 張數帶正負號：+1,725 張 */
export function fmtNetLots(n) {
  if (n == null || !Number.isFinite(n)) return '—';
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('en-US')} 張`;
}

/**
 * 法人連買說明。inst：'trust'｜'foreign'｜'both'｜null
 * @returns {{ label: string, detail: string, has: boolean }}
 */
export function instText(p, days = 3) {
  const detail = `近 ${days} 天：投信 ${fmtNetLots(p.trustNet3)}、外資 ${fmtNetLots(p.foreignNet3)}`;
  switch (p.inst) {
    case 'both': return { label: `投信、外資都連 ${days} 天買`, detail, has: true };
    case 'trust': return { label: `投信連 ${days} 天買`, detail, has: true };
    case 'foreign': return { label: `外資連 ${days} 天買`, detail, has: true };
    default: return { label: '無', detail, has: false };
  }
}

/** 某檔股票的條件徽章：[{ id, mark, name, isNew }]，依條件編號排序 */
export function badgesOf(p, cmap) {
  const fresh = new Set(p.newConditions ?? []);
  return (p.conditions ?? [])
    .filter((id) => cmap[id])
    .map((id) => ({ id, mark: cmap[id].mark, name: cmap[id].name, no: cmap[id].no, isNew: fresh.has(id) }))
    .sort((a, b) => a.no - b.no);
}

/** 依條件篩選；'all' 不篩 */
export const filterBy = (list, id) => (id === 'all' ? list : list.filter((x) => (x.conditions ?? []).includes(id)));

export const STATUS = {
  waiting: { label: '還沒買進', cls: 'is-waiting' },
  missed: { label: '買不到', cls: 'is-missed' },
  holding: { label: '持有中', cls: 'is-holding' },
  exited: { label: '已出場', cls: 'is-exited' },
};

/** 追蹤列的報酬欄文字：已出場「−10.15%」、持有中「目前 −0.60%」、還沒買進「—」 */
export function trackReturnText(r) {
  if (r.status === 'waiting' || r.status === 'missed' || r.returnPct == null) return '—';
  if (r.status === 'holding') return `目前 ${fmtPct(r.returnPct)}`;
  return r.exitReason === 'stop' ? `${fmtPct(r.returnPct)}（停損）` : fmtPct(r.returnPct);
}

/** 用 dates 清單挑出要顯示的日期：網址指定且存在就用，否則最新 */
export function pickDate(dates = [], wanted, latest) {
  if (wanted && dates.includes(wanted)) return wanted;
  return latest && dates.includes(latest) ? latest : dates[dates.length - 1] ?? null;
}

/** 這檔最強的條件（編號最小），用來決定卡片顏色與主標籤 */
export function bestCondition(p, cmap) {
  return badgesOf(p, cmap)[0] ?? null;
}

/** 今天第一次出現（10 天內沒出現過任何一個它符合的條件）才算「新」；回測只算第一次出現 */
export const isNewPick = (p) => (p.newConditions ?? []).length > 0;

/** 一句話重點：漲停、量、法人 */
export function headline(p, days = 3) {
  const parts = [];
  if ((p.limitUps10 ?? 0) >= 2) parts.push(`10 天 ${p.limitUps10} 根漲停`);
  if (p.volRatio != null) parts.push(`量是平常 ${p.volRatio >= 10 ? Math.round(p.volRatio) : p.volRatio.toFixed(1)} 倍`);
  const inst = instText(p, days);
  parts.push(inst.has ? inst.label : '法人沒有連買');
  return parts.join('・');
}

/**
 * 離 10 日線多遠＝股價漲離均線多少，用來分組（不是出場線）。
 * @returns {{ level: 'low'|'mid'|'high'|'unknown', label: string, text: string }}
 */
export function gapInfo(p) {
  const g = p.exitGapPct;
  if (p.exitLine == null || g == null) return { level: 'unknown', label: '10 日線不明', text: '均線資料不足' };
  const label = `離 10 日線 ${Math.abs(g).toFixed(1)}%`;
  if (g <= 8) return { level: 'low', label, text: '還沒漲遠' };
  if (g <= 15) return { level: 'mid', label, text: '漲了一段' };
  return { level: 'high', label, text: '漲離均線很遠，追高風險大' };
}

/** 停損價（以今天收盤估）：實際以隔天收盤買進價 × (1 − stopPct%) 為準。 */
export function stopText(p, stopPct = 10) {
  if (p.close == null) return '';
  return `收盤跌破買進價 −${stopPct}% 就賣（以今天收盤估約 ${fmtPrice(Math.round(p.close * (1 - stopPct / 100) * 100) / 100)} 元）`;
}

const md = (d) => `${Number(d.slice(5, 7))}/${d.slice(8, 10)}`;

/**
 * 處置股／注意股標記。disposal 是當天正在處置或即將開始的那一段。
 * @returns {Array<{ kind: 'disposal'|'attention', label: string, text: string }>}
 */
export function marketFlags(p, date) {
  const out = [];
  if (p.disposal) {
    const now = p.disposal.from <= date;
    out.push({
      kind: 'disposal',
      label: now ? `處置中 ${md(p.disposal.from)}～${md(p.disposal.to)}` : `${md(p.disposal.from)} 起處置`,
      text: '處置期間分盤撮合（每 5 或 20 分鐘才成交一次），可能要先付款，買賣都比較難',
    });
  }
  if (p.attention && !p.disposal) out.push({ kind: 'attention', label: '注意股', text: '再漲可能被列處置' });
  return out;
}

/**
 * 每張卡片的結論（依 config.verdicts 的回測分組）：chase 可以追／weak 優勢小／skip 別追。
 * 處置股（正在處置或即將處置）一律別追：分盤撮合買賣受限，這一點沒有回測。
 * @returns {{ id: string, label: string, reason: string, level: object }}
 */
export function verdictOf(p, v) {
  const lv = Object.fromEntries(v.levels.map((l) => [l.id, l]));
  const mk = (id, reason) => ({ id, label: lv[id].label, reason, level: lv[id] });
  if (p.disposal) return mk('skip', '處置股買賣受限');
  if ((p.conditions ?? []).includes('limitUp')) {
    if ((p.limitUps10 ?? 0) >= v.skipMinLimitUps) return mk('skip', `已經 ${p.limitUps10} 根漲停，再追沒有優勢`);
    if (p.exitGapPct != null && p.exitGapPct <= v.chaseMaxGapPct) return mk('chase', `${p.limitUps10} 根漲停、還沒漲離均線太遠`);
    return mk('weak', '漲停根數還好，但已漲離均線太遠');
  }
  return mk('weak', '突破但沒有連續漲停，過去優勢小');
}

/** 設定檔裡的說明文字：先跳脫 HTML，再把 **粗體** 換成 <strong>（只給 v-html 用在自家設定檔文字）。 */
export function richText(text = '') {
  const esc = String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return esc.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}
