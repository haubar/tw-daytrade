// netlify/functions/lib/nextday/strategies/scoring.mjs
//
// 倒貨壓力（§3.2）、承接力（§3.3）、當沖風險 R（§3.4a）。全部是純函式：
// 輸入當天與歷史資料、參數，輸出分數與因子明細。缺值因子不計，以有資料的滿分換算。

import { factor, isLimitUp, limitUpPrice, linear, pctText, totalScore } from './util.mjs';

const lots = (shares) => (shares === null || shares === undefined ? null : shares / 1000);

/**
 * @param {object} ctx
 * @param {object} ctx.stock          T 日 stockDaily
 * @param {Array}  ctx.branchRows     T 日觀察分點對此股的列（買超與賣超）
 * @param {Map}    ctx.replayRates    computeReplayRates 結果
 * @param {object} cfg config.pressure
 */
export function scorePressure({ stock, branchRows, replayRates }, cfg) {
  const volLots = lots(stock.volume);
  // 缺張數時以「淨買金額（仟元）÷ 收盤價」估算張數（1 張 = 1000 股，仟元 = 1000 元，單位剛好抵銷）
  let estimated = false;
  const rowLots = (r) => {
    if (r.netLots !== null) return r.netLots;
    if (r.netAmtK !== null && stock.close) {
      estimated = true;
      return r.netAmtK / stock.close;
    }
    return null;
  };
  const lotValues = branchRows.map(rowLots).filter((v) => v !== null);
  const hasLots = lotValues.length > 0;
  const netLots = lotValues.reduce((s, v) => s + v, 0);
  const ratioPct = hasLots && volLots ? (netLots / volLots) * 100 : null;

  const buyers = branchRows.filter((r) => r.side === 'buy' && ((r.netLots ?? 0) > 0 || (r.netAmtK ?? 0) > 0));
  // 回吐率：依淨買金額加權；沒有金額時改用張數
  let wSum = 0;
  let rSum = 0;
  const flags = new Set();
  const branchDetail = [];
  for (const r of buyers) {
    const rr = replayRates.get(r.branchId);
    const rate = rr?.rate ?? cfg.replay.defaultRate;
    if (!rr || rr.flags.includes('樣本不足')) flags.add('樣本不足');
    const w = r.netAmtK ?? (r.netLots !== null && stock.close ? r.netLots * stock.close : 0);
    wSum += w;
    rSum += w * rate;
    branchDetail.push({
      branchName: r.branchName,
      branchId: r.branchId,
      netLots: r.netLots,
      netAmtK: r.netAmtK,
      replayRate: rr ? rr.rate : cfg.replay.defaultRate,
      replaySamples: rr?.samples ?? 0,
      flags: rr ? rr.flags : ['樣本不足'],
    });
  }
  const replay = wSum > 0 ? rSum / wSum : null;

  const count = buyers.length;
  const countScores = cfg.branchCount.scores;
  const countScore = countScores[Math.min(count, countScores.length - 1)];

  const lu = isLimitUp(stock);
  const range = stock.high !== null && stock.low !== null ? stock.high - stock.low : null;
  const pos = range ? (stock.close - stock.low) / range : null;
  let closeScore = null;
  if (lu) closeScore = cfg.closeStrength.limitUp;
  else if (pos !== null) closeScore = pos >= cfg.closeStrength.strongAt ? cfg.closeStrength.strong : 0;
  else if (stock.close !== null) closeScore = 0; // 一價到底且非漲停

  const marginPct =
    stock.marginPrevBal && stock.marginBal !== null ? ((stock.marginBal - stock.marginPrevBal) / stock.marginPrevBal) * 100 : null;

  const factors = [
    factor('branchNetRatio', '觀察分點合計淨買 ÷ 成交量', {
      value: ratioPct, display: pctText(ratioPct), max: cfg.branchNetRatio.max,
      score: linear(ratioPct, 0, cfg.branchNetRatio.fullAtPct, cfg.branchNetRatio.max),
      note: estimated ? '部分分點只有金額，張數以金額 ÷ 收盤價估算' : null,
    }),
    factor('replay', '分點歷史回吐率（金額加權）', {
      value: replay, display: replay === null ? '—' : pctText(replay * 100, 0), max: cfg.replay.max,
      score: replay === null ? null : replay * cfg.replay.max,
      note: flags.has('樣本不足') ? '有分點樣本不足，以 50% 計' : null,
    }),
    factor('branchCount', '同買觀察分點家數', { value: count, display: `${count} 家`, max: cfg.branchCount.max, score: countScore }),
    factor('closeStrength', '收盤強度', {
      value: pos, display: lu ? '漲停' : pos === null ? '—' : `收在當日區間 ${pctText(pos * 100, 0)}`, max: cfg.closeStrength.max, score: closeScore,
    }),
    factor('marginIncrease', '融資單日增幅', {
      value: marginPct, display: pctText(marginPct), max: cfg.marginIncrease.max,
      score: linear(marginPct, 0, cfg.marginIncrease.fullAtPct, cfg.marginIncrease.max),
    }),
  ];
  const total = totalScore(factors);
  if (total.partial) flags.add('資料不足');
  return { score: total.score, factors, branches: branchDetail, flags: [...flags], netLots: hasLots ? Math.round(netLots) : null };
}

/**
 * @param {object} ctx
 * @param {object} ctx.stock
 * @param {number|null} ctx.concentration5dPct  5 日集中度（%），null = 沒資料
 * @param {string} ctx.marketState
 * @param {object} cfg config.support
 */
export function scoreSupport({ stock, concentration5dPct, marketState }, cfg) {
  const volLots = lots(stock.volume);
  const trustPct = stock.trustNet !== null && volLots ? (lots(stock.trustNet) / volLots) * 100 : null;
  const foreignPct = stock.foreignNet !== null && volLots ? (lots(stock.foreignNet) / volLots) * 100 : null;
  const rank = stock.mainForceRank;

  const factors = [
    factor('trust', '投信買超 ÷ 成交量', {
      value: trustPct, display: pctText(trustPct), max: cfg.trust.max, score: linear(trustPct, 0, cfg.trust.fullAtPct, cfg.trust.max),
    }),
    factor('foreign', '外資買超 ÷ 成交量', {
      value: foreignPct, display: pctText(foreignPct), max: cfg.foreign.max, score: linear(foreignPct, 0, cfg.foreign.fullAtPct, cfg.foreign.max),
    }),
    factor('concentration5d', '5 日籌碼集中度', {
      value: concentration5dPct, display: pctText(concentration5dPct), max: cfg.concentration5d.max,
      score: concentration5dPct === null ? null : concentration5dPct > 0 ? cfg.concentration5d.max : 0,
    }),
    factor('mainForceRank', '主力買超排行', {
      value: rank?.rank ?? null,
      display: rank === null || rank === undefined ? '無資料' : rank.side === 'buy' ? `買超第 ${rank.rank} 名` : rank.side === 'sell' ? `賣超第 ${rank.rank} 名` : '不在排行',
      max: cfg.mainForceRank.max,
      score: rank === null || rank === undefined ? null : rank.side === 'buy' ? cfg.mainForceRank.max : 0,
      note: rank === null || rank === undefined ? '主力排行沒有歷史資料' : null,
    }),
    factor('marketBullish', '大盤偏多', {
      value: marketState, display: { bullish: '偏多', neutral: '中性', bearish: '偏空' }[marketState] ?? '—', max: cfg.marketBullish.max,
      score: marketState ? (marketState === 'bullish' ? cfg.marketBullish.max : 0) : null,
    }),
  ];
  const total = totalScore(factors);
  // 主力排行沒有歷史資料是已知限制，不單獨觸發「資料不足」
  const otherMissing = factors.some((f) => f.missing && f.key !== 'mainForceRank');
  return { score: total.score, factors, flags: otherMissing ? ['資料不足'] : [] };
}

/** 連續漲停天數（含 T 日），history 為 T 日（含）以前依日期排序的 stockDaily。 */
export function limitUpStreak(history) {
  let n = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    if (isLimitUp(history[i])) n++;
    else break;
  }
  return n;
}

/**
 * 當沖風險 R（0–100，越高越危險）。
 * @param {object} ctx
 * @param {Array}  ctx.history  T 日（含）以前的 stockDaily，依日期排序（至少 1 筆）
 * @param {'long'|'short'} ctx.side
 * @param {string} ctx.marketState
 * @param {object} cfg config.risk
 */
export function scoreRisk({ history, side, marketState }, cfg) {
  const stock = history.at(-1);
  const dtPct = stock.dayTradeShares !== null && stock.volume ? (stock.dayTradeShares / stock.volume) * 100 : null;

  const last5 = history.slice(-5).filter((s) => s.prevClose && s.high !== null && s.low !== null);
  const amp = last5.length ? (last5.reduce((s, x) => s + (x.high - x.low) / x.prevClose, 0) / last5.length) * 100 : null;

  const lastN = history.slice(-cfg.runUp.days);
  const runUpPct =
    lastN.length === cfg.runUp.days && lastN.every((s) => s.changePct !== null)
      ? (lastN.reduce((p, s) => p * (1 + s.changePct / 100), 1) - 1) * 100
      : null;
  const streak = limitUpStreak(history);
  const runUpScore =
    runUpPct === null && streak < cfg.runUp.fullAtLimitUpStreak
      ? null
      : streak >= cfg.runUp.fullAtLimitUpStreak
        ? cfg.runUp.max
        : linear(runUpPct, 0, cfg.runUp.fullAtPct, cfg.runUp.max);

  const shortRatio = stock.marginBal ? (stock.shortBal / stock.marginBal) * 100 : stock.marginBal === 0 ? 0 : null;

  const factors = [
    factor('dayTradeRatio', '當沖率（當沖量 ÷ 成交量）', {
      value: dtPct, display: pctText(dtPct), max: cfg.dayTradeRatio.max, score: linear(dtPct, 0, cfg.dayTradeRatio.fullAtPct, cfg.dayTradeRatio.max),
    }),
    factor('amplitude5d', '近 5 日平均振幅', {
      value: amp, display: pctText(amp), max: cfg.amplitude5d.max, score: linear(amp, cfg.amplitude5d.zeroAtPct, cfg.amplitude5d.fullAtPct, cfg.amplitude5d.max),
      note: last5.length < 5 && last5.length > 0 ? `只有 ${last5.length} 日資料` : null,
    }),
    factor('runUp', `近 ${cfg.runUp.days} 日累計漲幅／連續漲停`, {
      value: runUpPct, display: `${pctText(runUpPct)}${streak ? `，連續漲停 ${streak} 日` : ''}`, max: cfg.runUp.max, score: runUpScore,
    }),
    factor('lowValue', '成交金額過小', {
      value: stock.value, display: stock.value === null ? '—' : `${(stock.value / 1e8).toFixed(1)} 億`, max: cfg.lowValue.max,
      score: linear(stock.value, cfg.lowValue.zeroAt, cfg.lowValue.fullBelow, cfg.lowValue.max),
    }),
    factor('attention', 'T 日被公布注意', {
      value: stock.attention, display: stock.attention === null ? '—' : stock.attention ? '是' : '否', max: cfg.attention.max,
      score: stock.attention === null ? null : stock.attention ? cfg.attention.max : 0,
    }),
  ];
  if (side === 'short') {
    factors.push(factor('shortSqueeze', '券資比（軋空風險）', {
      value: shortRatio, display: pctText(shortRatio), max: cfg.shortSqueeze.max, score: linear(shortRatio, 0, cfg.shortSqueeze.fullAtPct, cfg.shortSqueeze.max),
    }));
  } else {
    factors.push(factor('marketBearish', '大盤偏空', {
      value: marketState, display: marketState === 'bearish' ? '偏空' : '否', max: cfg.marketBearish.max,
      score: marketState ? (marketState === 'bearish' ? cfg.marketBearish.max : 0) : null,
    }));
  }
  const total = totalScore(factors);
  const level = total.score === null ? null : total.score >= cfg.levels.high ? 'high' : total.score >= cfg.levels.medium ? 'medium' : 'low';
  return { score: total.score, level, factors, flags: total.partial ? ['資料不足'] : [], limitUp: isLimitUp(stock), limitUpPrice: limitUpPrice(stock.prevClose) };
}
