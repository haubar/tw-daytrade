// src/utils/watchlistAnalysis.js
// 主畫面「我的自選（共用）」白話分析的顯示規則：顏色、數字寫法、名詞解釋、每個數字「這代表什麼」。
// 純函式，不碰 Vue，方便用 node --test 測。
//
// 顏色原則（台股慣例紅漲綠跌）：good＝紅（surge）、bad＝綠（ebb）、warn＝金、info＝中性。
// 這樣「偏多／好消息」和上漲同色、「偏空／壞消息」和下跌同色，不會一個紅一個綠互相打架。

import { cardId } from '../nextday/lib/branches.js';

export const MISSING = '—';

const isNum = (value) => value != null && Number.isFinite(Number(value));

export const TONE_TEXT = {
  good: 'text-surge',
  bad: 'text-ebb',
  warn: 'text-gold',
  info: 'text-paper',
  neutral: 'text-paper',
};

export const BADGE_CLASS = {
  good: 'border-surge/40 bg-surge/10 text-surge',
  bad: 'border-ebb/40 bg-ebb/10 text-ebb',
  warn: 'border-gold/50 bg-gold/15 text-gold',
  info: 'border-hairline bg-ink/40 text-mute',
};

export const toneText = (tone) => TONE_TEXT[tone] ?? TONE_TEXT.info;
export const badgeClass = (tone) => BADGE_CLASS[tone] ?? BADGE_CLASS.info;

/** 漲跌顏色：漲紅、跌綠、平盤中性。 */
export const changeClass = (pct) => {
  if (!isNum(pct) || Number(pct) === 0) return 'text-mute';
  return Number(pct) > 0 ? 'text-surge' : 'text-ebb';
};

export const fmtPrice = (value) => {
  if (!isNum(value)) return MISSING;
  return Number(value).toLocaleString('zh-TW', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
};

export const fmtInt = (value) => (isNum(value) ? Math.round(Number(value)).toLocaleString('zh-TW') : MISSING);

/** ▲2.35% ／ ▼1.20% ／ 0.00%（平盤不加箭頭）。 */
export const fmtChange = (pct) => {
  if (!isNum(pct)) return MISSING;
  const n = Number(pct);
  if (n === 0) return '0.00%';
  return `${n > 0 ? '▲' : '▼'}${Math.abs(n).toFixed(2)}%`;
};

/**
 * 用收盤價和漲跌幅反推「比昨天多幾元」。漲跌幅只到小數 2 位，反推有誤差，
 * 所以 10 元以上取整數、以下取 1 位小數，畫面上標「約」。
 */
export const priceDiff = (close, pct) => {
  if (!isNum(close) || !isNum(pct) || Number(pct) <= -100) return null;
  const raw = Number(close) - Number(close) / (1 + Number(pct) / 100);
  return Math.abs(raw) >= 10 ? Math.round(raw) : Math.round(raw * 10) / 10;
};

export const fmtPriceDiff = (diff) => {
  if (!isNum(diff)) return MISSING;
  const n = Number(diff);
  if (n === 0) return '平盤';
  return `${n > 0 ? '漲' : '跌'}約 ${fmtPrice(Math.abs(n))} 元`;
};

/** 買賣超：正數「買超」、負數「賣超」。 */
export const fmtNetLots = (lots) => {
  if (!isNum(lots)) return MISSING;
  const n = Math.round(Number(lots));
  if (n === 0) return '沒有買賣';
  return `${n > 0 ? '買超' : '賣超'} ${Math.abs(n).toLocaleString('zh-TW')} 張`;
};

export const netTone = (lots) => {
  if (!isNum(lots) || Number(lots) === 0) return 'info';
  return Number(lots) > 0 ? 'good' : 'bad';
};

/** streak：正數連買、負數連賣。 */
export const fmtStreak = (streak) => {
  if (!isNum(streak) || Number(streak) === 0) return '';
  const n = Math.round(Number(streak));
  return n > 0 ? `連買 ${n} 天` : `連賣 ${-n} 天`;
};

const WHO = {
  foreign: { name: '外資', buy: '大型國際資金近一週在買，通常代表看好', sell: '大型國際資金近一週在賣，股價比較容易被壓' },
  trust: { name: '投信', buy: '國內基金近一週在買，投信常連續買同一檔，可留意是否持續', sell: '國內基金近一週在賣，可能在調整持股' },
};

/** 外資／投信：近 5 日張數＋連買賣天數 → 一句白話。 */
export const institutionMeaning = (who, lots5, streak) => {
  const meta = WHO[who];
  if (!meta || !isNum(lots5)) return '沒有資料。';
  const n = Number(lots5);
  if (n === 0) return `${meta.name}近一週幾乎沒有進出，影響不大。`;
  const streakNote = isNum(streak) && Math.abs(Number(streak)) >= 3
    ? `，而且已經${fmtStreak(streak)}，方向很一致`
    : '';
  return `${n > 0 ? meta.buy : meta.sell}${streakNote}。`;
};

/** 融資：散戶借錢買股。增加代表散戶追進，籌碼較分散；減少代表散戶退場。 */
export const marginMeaning = (changeLots, pct5) => {
  if (!isNum(changeLots) && !isNum(pct5)) return '沒有資料。';
  const base = isNum(pct5) ? Number(pct5) : Number(changeLots);
  // 今天與近 5 天方向相反：不下結論，避免「今天增加」卻寫「散戶退場」
  if (isNum(changeLots) && isNum(pct5) && Number(changeLots) * Number(pct5) < 0) {
    return Number(pct5) < 0
      ? '近 5 天借錢買的散戶在減少，今天又有人借錢買進，方向還不明確。'
      : '近 5 天借錢買的散戶在增加，今天有一部分退場，方向還不明確。';
  }
  if (base > 0) {
    return isNum(pct5) && Number(pct5) >= 10
      ? '借錢買的散戶近一週明顯變多，股價一旦轉弱，容易出現斷頭賣壓。'
      : '借錢買的散戶變多，表示有人看好，但籌碼也比較分散。';
  }
  if (base < 0) return '借錢買的散戶在退場，籌碼變得比較乾淨。';
  return '借錢買的散戶人數差不多，沒有明顯變化。';
};

/** 券資比（%）：放空張數 ÷ 融資張數。越高代表看壞的人越多，但股價若上漲他們要買回（軋空）。 */
export const shortRatioTone = (pct) => (isNum(pct) && Number(pct) >= 30 ? 'warn' : 'info');

export const shortRatioMeaning = (pct) => {
  if (!isNum(pct)) return '沒有資料。';
  const n = Number(pct);
  if (n >= 30) return '偏高：放空的人很多。股價如果上漲，他們得買回來，可能把股價推得更高（叫「軋空」）；下跌時則代表看壞的人是對的。';
  if (n >= 10) return '中等：有一些人在放空，屬於常見範圍。';
  return '偏低：幾乎沒人放空，這個數字影響不大。';
};

/** 每 100 張融資，有幾張是放空的——把百分比換成好懂的比例。 */
export const fmtShortRatio = (pct) => {
  if (!isNum(pct)) return MISSING;
  const n = Number(pct);
  if (n < 1) return `${n.toFixed(1)}%（幾乎沒有融券）`;
  return `${n.toFixed(1)}%（每 100 張融資對 ${Math.round(n)} 張融券）`;
};

const VOLUME_NOTE = {
  爆量: '交易非常熱絡，常出現在大漲大跌或有消息的時候，隔天波動通常比較大。',
  量增: '比平常熱絡，有更多人在買賣這檔。',
  正常: '和平常差不多。',
  量縮: '比平常冷清，多數人在觀望。',
};

export const volumeMeaning = (volume) => {
  if (!volume || !isNum(volume.lots)) return '沒有成交量資料。';
  const parts = [`今天成交 ${fmtInt(volume.lots)} 張`];
  if (isNum(volume.avg5Lots)) parts.push(`近 5 天平均每天 ${fmtInt(volume.avg5Lots)} 張`);
  let text = parts.join('，');
  if (isNum(volume.ratio)) text += `，大約是平常的 ${Number(volume.ratio).toFixed(1)} 倍`;
  text += '。';
  const note = VOLUME_NOTE[volume.label];
  return note ? `${text}${note}` : text;
};

export const volumeTone = (label) => (label === '爆量' ? 'warn' : label === '量增' ? 'good' : 'info');

/** 趨勢：把 above5／above20／ma20Rising 翻成幾句話。 */
export const trendLines = (trend) => {
  if (!trend) return [];
  const lines = [];
  if (trend.above5 != null) {
    lines.push(trend.above5
      ? { tone: 'good', text: `收盤在 5 日線（${fmtPrice(trend.ma5)}）之上：最近一週買的人大多賺錢，短線偏強。` }
      : { tone: 'bad', text: `收盤跌破 5 日線（${fmtPrice(trend.ma5)}）：最近一週買的人大多賠錢，短線偏弱。` });
  }
  if (trend.above20 != null) {
    lines.push(trend.above20
      ? { tone: 'good', text: `收盤在 20 日線（${fmtPrice(trend.ma20)}）之上：近一個月的走勢偏強。` }
      : { tone: 'bad', text: `收盤在 20 日線（${fmtPrice(trend.ma20)}）之下：近一個月的走勢偏弱。` });
  }
  if (trend.ma20Rising != null) {
    lines.push(trend.ma20Rising
      ? { tone: 'good', text: '20 日線往上彎：中期方向向上。' }
      : { tone: 'bad', text: '20 日線往下彎：中期方向向下。' });
  }
  return lines;
};

export const POSITION_TEXT = {
  full: { label: '可以全倉', note: '照策略設定的完整金額進場', tone: 'good' },
  half: { label: '建議半倉', note: '風險較高，只用平常一半的錢', tone: 'warn' },
  none: { label: '不建議進場', note: '條件不夠，先觀察就好', tone: 'warn' },
};

// 風險不用紅綠：高風險用綠色會被誤看成「安全」，低風險用紅色會被看成「危險」。
export const RISK_TEXT = {
  low: { label: '低', tone: 'info' },
  medium: { label: '中', tone: 'warn' },
  high: { label: '高', tone: 'warn' },
};

export const DIRECTION_TEXT = {
  bullish: { label: '偏多', tone: 'good' },
  weakening: { label: '轉弱', tone: 'bad' },
};

export const MARKET_TONE = { bullish: 'good', neutral: 'info', bearish: 'bad' };

export const nextdayCardUrl = (code) => `/nextday.html#${cardId(code)}`;

export const pointsByTopic = (points, topic) => (Array.isArray(points) ? points.filter((p) => p.topic === topic) : []);

const WEEKDAY = ['日', '一', '二', '三', '四', '五', '六'];

/** '2026-12-16' → '12/16（三）'。 */
export const fmtShortDate = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!m) return MISSING;
  const day = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
  return `${+m[2]}/${+m[3]}（${WEEKDAY[day]}）`;
};

/** 名詞解釋：<Term> 元件用。 */
export const GLOSSARY = {
  收盤價: '今天最後一筆成交的價格，也是明天漲跌的比較基準。',
  漲跌: '和昨天收盤價比，今天漲或跌了多少。台股紅色是漲、綠色是跌。',
  張: '台股買賣單位，1 張 = 1,000 股。',
  成交量: '今天總共買賣了幾張。量大代表很多人在交易。',
  均量: '最近 5 個交易日平均每天成交幾張，用來比較今天是不是特別熱絡。',
  '5 日線': '最近 5 個交易日收盤價的平均，約等於最近一週買進的人的平均成本。',
  '20 日線': '最近 20 個交易日收盤價的平均，約等於最近一個月買進的人的平均成本，常被當成中期趨勢的分界。',
  外資: '外國的投資機構（例如國際基金、外商銀行），資金大，買賣常影響股價方向。',
  投信: '國內的基金公司，常會連續幾天買同一檔股票。',
  買超: '買進的張數比賣出多。賣超則相反。',
  融資: '向券商借錢買股票。融資增加＝借錢買的散戶變多。',
  融券: '向券商借股票來先賣，賭股價會跌（放空）。',
  券資比: '融券張數 ÷ 融資張數。越高代表放空的人越多。',
  觀察分點: '我們固定追蹤的 5 家券商分公司，常是短線大戶下單的地方；他們大買或大賣時值得留意。',
  隔天當沖: '今天收盤後挑股票，明天（下一個交易日）同一天買進賣出、不留到隔天的做法。',
  當沖: '同一天內買進又賣出，不留股票過夜。',
  部位: '要投入多少錢。全倉＝策略設定的完整金額，半倉＝一半。',
  風險等級: '綜合波動、籌碼等因素估計這檔明天當沖的風險，不是保證。',
  趨勢參考標籤: '系統依過去走勢自動貼的標籤，看的是未來幾天到幾週，只供參考，不是買賣建議。',
  大盤: '整體台股市場（加權指數）的狀況。大盤偏空時，個股也比較難漲。',
  注意股: '交易所發現最近漲跌、成交量或週轉率異常而公布的股票。只是提醒，但常代表波動很大。',
  處置股: '注意股情況持續或更嚴重時，交易所會限制交易一段時間（例如要先付錢才能買、每 5 或 20 分鐘才撮合一次）。',
  ATR: '平均真實波動幅度：最近 14 個交易日，每天「最高到最低（含跳空）」的平均。數字越大代表這檔每天晃得越兇。',
  停損: '事先決定「跌到這裡就認賠賣出」的價格，避免小賠變大賠。',
  停利: '事先決定「漲到這裡就先賣出賺到的部分」的價格。',
  風險報酬比: '可能賺的 ÷ 可能賠的。1：2 代表冒 1 塊錢的風險去賺 2 塊錢，不代表一定會賺。',
  月營收: '公司每個月公布的營業收入（賣東西收到的錢），每月 10 日前公布上個月的數字。',
  月增率: '這個月營收比上個月多或少幾 %。容易受工作天數、淡旺季影響。',
  年增率: '這個月營收比去年同一個月多或少幾 %。可以排除淡旺季，比月增率更能看出成長。',
};

/** 營收（仟元）→「138.55 億」／「2,612 萬」。 */
export const fmtRevenueK = (k) => {
  if (!isNum(k)) return MISSING;
  const yuan = Number(k) * 1000;
  if (Math.abs(yuan) >= 1e8) return `${(yuan / 1e8).toLocaleString('zh-TW', { maximumFractionDigits: 2 })} 億元`;
  return `${Math.round(yuan / 1e4).toLocaleString('zh-TW')} 萬元`;
};

/** 增減率：+6.35%／−14.68%。 */
export const fmtSignedPct = (pct) => {
  if (!isNum(pct)) return MISSING;
  const n = Number(pct);
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(2)}%`;
};

/** 月營收的白話說明（以年增率為主，月增率容易受工作天數影響）。 */
export const revenueMeaning = (rev) => {
  if (!rev || rev.status !== 'ok') return rev?.reason || '月營收狀態未知。';
  const yoy = isNum(rev.yoyPct) ? Number(rev.yoyPct) : null;
  if (yoy === null) return '缺年增率，無法和去年同月比較。';
  if (yoy >= 20) return '比去年同月明顯成長，生意變好。';
  if (yoy > 0) return '比去年同月小幅成長。';
  if (yoy > -20) return '比去年同月小幅衰退。';
  return '比去年同月明顯衰退，要留意生意是否轉差。';
};

/** ATR 參考價的白話說明。 */
export const atrMeaning = (plan) => {
  if (!plan?.available) return plan?.reason || 'ATR 參考價目前無法計算。';
  return `這檔最近平均一天上下晃動約 ${fmtPrice(plan.atr14)} 元（收盤價的 ${plan.atrPct}%）。`
    + `假設用今天收盤 ${fmtPrice(plan.reference)} 元買進：跌到 ${fmtPrice(plan.stopLoss)} 元（往下 ${plan.stopMultiple} 倍的每日平均波動）可以考慮停損，`
    + `漲到 ${fmtPrice(plan.takeProfit)} 元（往上 ${plan.targetMultiple} 倍）可以考慮停利，每股可能賠 ${fmtPrice(plan.riskPerShare)} 元、可能賺 ${fmtPrice(plan.rewardPerShare)} 元。`;
};
