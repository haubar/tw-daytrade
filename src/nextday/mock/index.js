// src/nextday/mock/index.js
// 範例資料：端點失敗時使用，畫面會標「範例資料」。
// 格式完全照 docs/nextday/SIGNAL_SCHEMA.md；數字是虛構的，不代表真實行情。
// 刻意涵蓋：缺值因子、樣本不足、補算、注意股、暫停先賣後買、高風險、S2、NONE。

const f = (key, label, value, display, score, max) => ({
  key, label, value, display, score, max, missing: score === null,
});
const miss = (key, label, max) => ({ key, label, value: null, display: null, score: null, max, missing: true });

const LONG_ENTRY = {
  side: 'long',
  openRangePct: [-1, 3],
  skipIfOpenAbovePct: 6,
  trigger: '前 5 分鐘守住開盤價，再過該段高點',
  stopLoss: '跌破當日低點或虧 3%，先到者',
  exit: '當天收盤前',
};
const SHORT_ENTRY = {
  side: 'short',
  openRangePct: [2, 6],
  skipIfOpenAbovePct: 6,
  trigger: '前 5 分鐘不過高，並跌破開盤價',
  stopLoss: '過當日高點或虧 3%，先到者',
  exit: '收盤前一定回補',
};

function pressureFactors({ ratio, replay, count, close, margin }) {
  return [
    f('branchNetRatio', '觀察分點淨買 ÷ 成交量', ratio, `${(ratio * 100).toFixed(1)}%`, Math.min(30, Math.round((ratio / 0.2) * 300) / 10), 30),
    replay === null
      ? miss('replayRate', '分點歷史回吐率（加權）', 25)
      : f('replayRate', '分點歷史回吐率（加權）', replay, `${Math.round(replay * 100)}%`, Math.round(replay * 250) / 10, 25),
    f('branchCount', '同買分點家數', count, `${count} 家`, count >= 3 ? 20 : count === 2 ? 14 : 8, 20),
    f('closeStrength', '收盤強度', close, close === 1 ? '漲停' : close.toFixed(2), close === 1 ? 15 : close >= 0.8 ? 8 : 0, 15),
    margin === null
      ? miss('marginChange', '融資單日增幅', 10)
      : f('marginChange', '融資單日增幅', margin, `${margin.toFixed(1)}%`, Math.max(0, Math.min(10, margin)), 10),
  ];
}

function supportFactors({ trust, foreign, bull }) {
  return [
    f('trustNet', '投信買超', trust, `${trust.toLocaleString('en-US')} 張`, trust > 0 ? 35 : 0, 35),
    f('foreignNet', '外資買超', foreign, `${foreign.toLocaleString('en-US')} 張`, foreign > 0 ? 25 : 0, 25),
    miss('concentration5d', '5 日籌碼集中度', 20),
    { ...miss('mainForceRank', '主力買超排行', 10), note: '主力排行沒有歷史資料' },
    f('marketBullish', '大盤偏多', bull, bull ? '是' : '否', bull ? 10 : 0, 10),
  ];
}

function riskFactors({ dt, amp, run, valueYi, attention, shortRatio, bear }) {
  const lin = (v, lo, hi, max) => Math.round(Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * max * 10) / 10;
  return [
    dt === null
      ? miss('dayTradeRatio', '當沖率', 25)
      : f('dayTradeRatio', '當沖率', dt, `${(dt * 100).toFixed(1)}%`, lin(dt, 0, 0.5, 25), 25),
    f('amplitude5d', '近 5 日平均振幅', amp, `${amp.toFixed(1)}%`, lin(amp, 3, 8, 20), 20),
    f('run3d', '近 3 日累計漲幅／連續漲停', run, `${run.toFixed(1)}%`, lin(run, 0, 20, 15), 15),
    f('lowValue', '成交金額太小', valueYi, `${valueYi.toFixed(1)} 億`, Math.round((1 - Math.max(0, Math.min(1, (valueYi - 1) / 2))) * 100) / 10, 10),
    f('attention', 'T 日注意股', attention, attention ? '是' : '否', attention ? 10 : 0, 10),
    // 只適用單一方向的因子：另一方向直接省略（ac 2026-12-14 確認）
    ...(shortRatio === undefined
      ? []
      : [f('shortSqueeze', '券資比（只算放空）', shortRatio, `${shortRatio.toFixed(1)}%`, lin(shortRatio, 0, 30, 10), 10)]),
    ...(bear === undefined ? [] : [f('marketBearish', '大盤偏空（只算做多）', bear, bear ? '是' : '否', bear ? 10 : 0, 10)]),
  ];
}

const sum = (list) => {
  const got = list.filter((x) => !x.missing);
  const max = got.reduce((s, x) => s + x.max, 0);
  return max ? Math.round((got.reduce((s, x) => s + x.score, 0) / max) * 1000) / 10 : null;
};

// T+1 漲停價：收盤 × 1.1，依台股升降單位無條件捨去（範例用簡化版）
function limitUp(close) {
  const raw = close * 1.1;
  const tick = raw < 10 ? 0.01 : raw < 50 ? 0.05 : raw < 100 ? 0.1 : raw < 500 ? 0.5 : raw < 1000 ? 1 : 5;
  return Math.round(Math.floor(raw / tick + 1e-9) * tick * 100) / 100;
}

// M4 趨勢參考標籤（SIGNAL_SCHEMA「M4」段）
const TREND_NAMES = { S3: '投信認養', S4: '籌碼集中', S5a: '軋空', S5b: '籌碼沉澱' };
const TREND_HORIZON = { S3: '5–20 日', S4: '5–20 日', S5a: '3–10 日', S5b: '3–10 日' };
const trendTag = (id, direction, reasons, flags = []) => ({ id, name: TREND_NAMES[id], direction, horizon: TREND_HORIZON[id], reasons, flags });

// 與 config/nextday.json 的 labels 一致（範例用）
// 與 config/nextday.json 的 trend 一致（範例用）
const MOCK_TREND = {
  historyDays: 31,
  lookbackDays: 10,
  horizons: [5, 10, 20],
  s3: { trustDays: 3, trustPctOfVolume: 5, maDays: 20, maRisingLookback: 5, exitTrustSellDays: 2, exitMaDays: 10 },
  s4: { conc5MinPct: 10, conc20MinPct: 5, rangeDays: 20, rangeMaxPct: 15, breakoutWithinDays: 3 },
  s5a: { shortMarginRatioPct: 30, highDays: 20, exitRatioDropPts: 5, exitVolumeMultiple: 2 },
  s5b: { marginDays: 5, marginDropPct: 8, noNewLowDays: 10, instTurnDays: 3 },
};

const MOCK_LABELS = { pressureHigh: 70, s2PressureMin: 50, supportHigh: 50 };

function signal(base) {
  const factors = {
    pressure: pressureFactors(base.p).map((x) => (base.notes?.[x.key] ? { ...x, note: base.notes[x.key] } : x)),
    support: supportFactors(base.s),
    risk: riskFactors(base.r),
  };
  const risk = sum(factors.risk);
  const riskLevel = risk >= 70 ? 'high' : risk >= 40 ? 'medium' : 'low';
  // position 取大盤（base.position）與風險等級中較保守者（SIGNAL_SCHEMA）
  const RANK = { full: 0, half: 1, none: 2 };
  const byRisk = { low: 'full', medium: 'half', high: 'none' }[riskLevel];
  const position = RANK[byRisk] > RANK[base.position] ? byRisk : base.position;
  return {
    code: base.code,
    name: base.name,
    market: base.market,
    industry: base.industry,
    hotSectors: base.hotSectors ?? [],
    strategy: base.strategy,
    label: base.label,
    pressure: sum(factors.pressure),
    support: sum(factors.support),
    risk,
    riskLevel,
    position,
    close: base.close,
    changePct: base.changePct,
    volumeLots: base.volumeLots,
    factors,
    branches: base.branches,
    entry:
      base.strategy === 'S1' || base.strategy === 'S2'
        ? { ...(base.strategy === 'S1' ? LONG_ENTRY : SHORT_ENTRY), limitUpPrice: limitUp(base.close) }
        : null,
    flags: [...(base.flags ?? []), ...(base.strategy === 'S2' && sum(factors.pressure) < MOCK_LABELS.pressureHigh ? ['試行門檻'] : [])],
    trendTags: base.trendTags ?? [],
    fubonUrl: `https://stockchannelnew.sinotrade.com.tw/z/zc/zco/zco_${base.code}.djhtm`,
    backfilled: base.backfilled ?? false,
    ...(base.updatedAt ? { updatedAt: base.updatedAt } : {}),
  };
}

const br = (branchName, netLots, netAmtK, replayRate, replaySamples, flags = []) => ({
  branchName, netLots, netAmtK, replayRate, replaySamples, flags,
});

function day1210() {
  return {
    date: '2026-12-10',
    tradeDate: '2026-12-11',
    configVersion: '2026-12-14.1',
    computedAt: '2026-12-10T10:45:00.000Z',
    filledAt: '2026-12-10T14:45:00.000Z',
    historical: false,
    market: {
      state: 'neutral',
      flags: [],
      reasons: ['加權在 20 日線下（-1.25%）'],
      taiexClose: 38930.1,
      taiexChangePct: 0.79,
      taiexMa20: 39424.29,
      taiexVsMa20Pct: -1.25,
      advancerRatio: 62.1,
      advancers: 640,
      decliners: 390,
      limitUp: 12,
      limitDown: 3,
    },
    sectors: [
      { industry: '玻璃陶瓷', stocks: 5, count: 1, avgChangePct: 3.1 },
      { industry: '光電', stocks: 98, count: 1, avgChangePct: 1.2 },
      { industry: '航運', stocks: 30, count: 1, avgChangePct: 1.4 },
      { industry: '半導體', stocks: 160, count: 2, avgChangePct: 0.9 },
      { industry: '電子零組件', stocks: 210, count: 1, avgChangePct: -0.6 },
      { industry: '金融保險', stocks: 40, count: 0, avgChangePct: -0.3 },
    ],
    excluded: [
      { code: '3017', name: '奇鋐', reason: 'T+1（2026-12-11）在處置期間' },
      { code: '8299', name: '群聯', reason: 'T 日不在可當沖名單' },
    ],
    replay: {
      '9268': { rate: 0.5, mean: 0.12, median: 0.1, samples: 3, missing: 0, supplemented: 0, flags: ['樣本不足'] },
      '8440': { rate: 0.5, mean: 0.2, median: 0.2, samples: 5, missing: 0, supplemented: 1, flags: ['樣本不足'] },
    },
    signals: [
      signal({
        code: '1802', name: '台玻', market: 'TWSE', industry: '玻璃陶瓷', hotSectors: ['玻纖布'],
        trendTags: [trendTag('S3', 'bullish', ['投信連買 3 日，合計占成交量 6.2%', '收盤在上揚的 20 日線上'], ['外資同買'])],
        strategy: 'S1', label: '偏多觀察', position: 'half', close: 70.9, changePct: 9.86, volumeLots: 242421,
        p: { ratio: 0.05, replay: 0.5, count: 2, close: 1, margin: 3.2 },
        s: { trust: 3200, foreign: 8100, bull: false },
        r: { dt: 0.38, amp: 6.2, run: 14.5, valueYi: 171.9, attention: false, bear: false },
        branches: [br('摩根大通', 4178, 296000, 0.5, 5, ['樣本不足']), br('凱基-台北', 7900, 560000, 0.5, 3, ['樣本不足'])],
        flags: ['樣本不足', '資料不足'],
      }),
      signal({
        code: '2618', name: '長榮航', market: 'TWSE', industry: '航運', hotSectors: ['航空'],
        trendTags: [trendTag('S4', 'bullish', ['5 日集中度 12.4%', '20 日高低差 11.8%（盤整）'], ['20 日待補'])],
        strategy: 'S1', label: '偏多觀察', position: 'half', close: 38.65, changePct: 6.18, volumeLots: 88412,
        p: { ratio: 0.038, replay: 0.5, count: 1, close: 0.86, margin: -0.4 },
        s: { trust: 1500, foreign: 6200, bull: false },
        r: { dt: 0.21, amp: 3.8, run: 7.1, valueYi: 33.8, attention: false, bear: false },
        branches: [br('摩根大通', 3380, 130000, 0.5, 5, ['樣本不足'])],
        flags: ['樣本不足', '資料不足'],
      }),
      signal({
        code: '3481', name: '群創', market: 'TWSE', industry: '光電',
        strategy: 'S1', label: '偏多觀察', position: 'half', close: 24.5, changePct: 7.22, volumeLots: 612000,
        p: { ratio: 0.012, replay: null, count: 1, close: 0.92, margin: 5.6 },
        notes: { branchNetRatio: '張數以金額 ÷ 收盤價估算' },
        s: { trust: 900, foreign: 12000, bull: false },
        r: { dt: 0.55, amp: 8.4, run: 22.1, valueYi: 149.0, attention: true, bear: false },
        branches: [br('凱基-台北', 7400, 181000, null, 0, ['資料不足'])],
        flags: ['資料不足', '注意股'],
      }),
      signal({
        code: '6182', name: '合晶', market: 'TPEx', industry: '半導體', hotSectors: ['矽晶圓'],
        strategy: 'S2', label: '倒貨風險高', position: 'half', close: 41.2, changePct: 9.97, volumeLots: 31200,
        p: { ratio: 0.21, replay: 0.78, count: 3, close: 1, margin: 11.2 },
        s: { trust: -200, foreign: 400, bull: false },
        r: { dt: 0.47, amp: 7.1, run: 18.0, valueYi: 12.8, attention: false, shortRatio: 8.5 },
        branches: [
          br('凱基-台北', 3100, 127000, 0.81, 42),
          br('凱基-松山', 2200, 90000, 0.74, 37),
          br('元大-土城永寧', 1250, 51000, 0.69, 18, ['樣本不足']),
        ],
        flags: ['樣本不足', '資料不足'],
        backfilled: true,
      }),
      signal({
        code: '2344', name: '華邦電', market: 'TWSE', industry: '半導體', hotSectors: ['記憶體'],
        strategy: 'NONE', label: '多空拉鋸', position: 'none', close: 52.3, changePct: 6.5, volumeLots: 402000,
        p: { ratio: 0.09, replay: 0.72, count: 3, close: 0.9, margin: 2.1 },
        s: { trust: 5100, foreign: 9800, bull: false },
        r: { dt: 0.42, amp: 5.5, run: 11.0, valueYi: 210.3, attention: false },
        branches: [br('凱基-台北', 1615, 84000, 0.72, 41), br('摩根大通', 938, 49000, 0.66, 33), br('美林', 902, 47000, 0.6, 29)],
        flags: ['資料不足'],
      }),
      signal({
        code: '8046', name: '南電', market: 'TWSE', industry: '電子零組件',
        strategy: 'NONE', label: '無優勢', position: 'none', close: 318.5, changePct: 6.2, volumeLots: 9800,
        p: { ratio: 0.06, replay: 0.4, count: 1, close: 0.55, margin: 0.8 },
        s: { trust: -120, foreign: -300, bull: false },
        r: { dt: 0.3, amp: 5.0, run: 9.0, valueYi: 31.2, attention: false },
        branches: [br('美林', 600, 19000, 0.4, 25)],
        flags: ['資料不足'],
      }),
    ],
    dataQuality: { missingSources: ['ZGK_F'], notes: ['範例資料：數字為虛構'] },
  };
}

function day1211() {
  const { filledAt: _f, ...d } = day1210(); // 12-11 沒有補算
  return {
    ...d,
    date: '2026-12-11',
    tradeDate: '2026-12-14',
    computedAt: '2026-12-11T10:45:00.000Z',
    excluded: [],
    market: {
      ...d.market,
      state: 'bearish',
      flags: ['資料不足'],
      reasons: ['加權跌 -1.59%（≤ -1.5%）', '上漲家數比例 24.3%（< 30%）'],
      taiexClose: 38310.4,
      taiexChangePct: -1.59,
      taiexMa20: null,
      taiexVsMa20Pct: null,
      advancerRatio: 24.3,
      advancers: 250,
      decliners: 780,
      limitUp: 5,
      limitDown: 9,
    },
    sectors: [
      { industry: '航運', stocks: 30, count: 1, avgChangePct: 0.8 },
      { industry: '半導體', stocks: 160, count: 1, avgChangePct: -1.1 },
    ],
    signals: [
      signal({
        code: '2609', name: '陽明', market: 'TWSE', industry: '航運',
        trendTags: [trendTag('S3', 'weakening', ['投信連 2 日賣超'], ['2026-12-08 曾標投信認養'])],
        strategy: 'S1', label: '偏多觀察', position: 'none', close: 72.1, changePct: 6.8, volumeLots: 120300,
        p: { ratio: 0.04, replay: 0.45, count: 1, close: 0.81, margin: 1.0 },
        s: { trust: 2100, foreign: 3300, bull: false },
        r: { dt: 0.58, amp: 8.9, run: 24.0, valueYi: 86.0, attention: true, bear: true },
        branches: [br('摩根大通', 4800, 340000, 0.45, 26)],
        flags: ['資料不足', '注意股', '補算'],
      }),
      signal({
        code: '4919', name: '新唐', market: 'TWSE', industry: '半導體',
        trendTags: [trendTag('S5a', 'bullish', ['券資比 34%，融券比前一日增加', '最高價創 20 日新高'], ['停券與回補日請自行確認'])],
        strategy: 'S2', label: '倒貨風險高', position: 'none', close: 102.5, changePct: 9.95, volumeLots: 15400,
        p: { ratio: 0.24, replay: 0.83, count: 2, close: 1, margin: 12.5 },
        s: { trust: 0, foreign: -150, bull: false },
        r: { dt: 0.52, amp: 7.6, run: 21.0, valueYi: 15.7, attention: true, shortRatio: 34 },
        branches: [br('凱基-台北', 2300, 230000, 0.85, 44), br('凱基-松山', 1400, 140000, 0.8, 36)],
        // 18:45 資料不足、20:45 補齊後重算（SIGNAL_SCHEMA「2026-12-15：20:45 更新」）
        flags: ['注意股', '暫停先賣後買', '更新'],
        updatedAt: '2026-12-11T12:45:00.000Z',
      }),
      // 放空試行門檻：壓力 60–69（labels.s2PressureMin～pressureHigh），builder 自動加「試行門檻」
      signal({
        code: '3036', name: '文曄', market: 'TWSE', industry: '電子通路',
        strategy: 'S2', label: '倒貨風險高', position: 'half', close: 128.5, changePct: 6.8, volumeLots: 22800,
        p: { ratio: 0.12, replay: 0.6, count: 2, close: 0.85, margin: 9 },
        s: { trust: -80, foreign: -300, bull: false },
        r: { dt: 0.38, amp: 6.2, run: 12.0, valueYi: 29.3, attention: false, shortRatio: 6.1 },
        branches: [br('凱基-台北', 1500, 192000, 0.62, 41), br('美林', 1240, 159000, 0.58, 39)],
        flags: ['資料不足'],
      }),
    ],
  };
}

export const MOCK_DAYS = { '2026-12-10': day1210(), '2026-12-11': day1211() };

export const MOCK_INDEX = {
  dates: Object.fromEntries(
    Object.values(MOCK_DAYS).map((d) => [
      d.date,
      {
        tradingDay: true,
        complete: true,
        signals: {
          computedAt: d.computedAt,
          count: d.signals.length,
          s1: d.signals.filter((s) => s.strategy === 'S1').length,
          s2: d.signals.filter((s) => s.strategy === 'S2').length,
          backfilled: false,
          historical: d.historical,
        },
        // 範例結果只有 12/10（mock/outcomes.js）
        outcomes: d.date === '2026-12-10' ? { computedAt: '2026-12-11T10:50:00.000Z', count: 6, entered: 3 } : null,
      },
    ]),
  ),
};

export const MOCK_CONFIG = { version: '2026-12-25.1', _note: '範例資料', labels: MOCK_LABELS, pool: { minChangePct: 6, s2MinChangePct: 3 }, trend: MOCK_TREND };

/** 指定日期沒有假資料時，用最新一天。 */
export function mockDay(date) {
  return MOCK_DAYS[date] ?? MOCK_DAYS['2026-12-11'];
}
