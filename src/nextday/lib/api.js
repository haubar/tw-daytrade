// src/nextday/lib/api.js
// 讀 nextday-data。端點出錯（連不上、5xx、400、非 JSON）時改用範例資料並回 sample: true；
// 回 404 代表該日沒有訊號，回 empty: true，不改用範例資料。

import { MOCK_CONFIG, MOCK_INDEX, mockDay } from '../mock/index.js';
import { MOCK_BRANCHSTATS, MOCK_OUTCOMES, MOCK_REPORT } from '../mock/outcomes.js';
import { mockBranchDay } from '../mock/branches.js';

const BASE = '/.netlify/functions/nextday-data';

async function getJson(url, fetchImpl) {
  const res = await fetchImpl(url, { headers: { accept: 'application/json' } });
  if (res.status === 404) return { notFound: true };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return { data: await res.json() };
}

export async function loadIndex(fetchImpl = fetch) {
  try {
    const { data, notFound } = await getJson(BASE, fetchImpl);
    if (notFound || !data || typeof data.dates !== 'object') throw new Error('索引格式不符');
    return { index: data, sample: false };
  } catch (err) {
    return { index: MOCK_INDEX, sample: true, error: String(err?.message ?? err) };
  }
}

export async function loadSignals(date, fetchImpl = fetch) {
  try {
    const { data, notFound } = await getJson(`${BASE}?date=${encodeURIComponent(date)}&type=signals`, fetchImpl);
    if (notFound) return { day: null, empty: true, sample: false };
    if (!data || !Array.isArray(data.signals)) throw new Error('訊號格式不符');
    return { day: data, empty: false, sample: false };
  } catch (err) {
    return { day: mockDay(date), empty: false, sample: true, error: String(err?.message ?? err) };
  }
}

export async function loadConfig(fetchImpl = fetch) {
  try {
    const { data, notFound } = await getJson(`${BASE}?type=config`, fetchImpl);
    if (notFound || !data) throw new Error('沒有設定');
    return { config: data, sample: false };
  } catch (err) {
    return { config: MOCK_CONFIG, sample: true, error: String(err?.message ?? err) };
  }
}

/**
 * M3 的讀取：404＝尚無資料（empty: true）；出錯才改用範例（sample: true）。
 * @param {string} query  例如 "type=report" 或 "date=2026-12-10&type=outcomes"
 * @param {(data:any)=>boolean} valid  回應格式檢查
 * @param {()=>any} mock  範例資料
 */
async function loadOrSample(query, valid, mock, fetchImpl) {
  try {
    const { data, notFound } = await getJson(`${BASE}?${query}`, fetchImpl);
    if (notFound) return { data: null, empty: true, sample: false };
    if (!valid(data)) throw new Error('格式不符');
    return { data, empty: false, sample: false };
  } catch (err) {
    return { data: mock(), empty: false, sample: true, error: String(err?.message ?? err) };
  }
}

export function sampleOutcomes(date) {
  return MOCK_OUTCOMES[date] ?? null;
}

export function loadOutcomes(date, fetchImpl = fetch) {
  return loadOrSample(
    `date=${encodeURIComponent(date)}&type=outcomes`,
    (d) => d && Array.isArray(d.outcomes),
    () => sampleOutcomes(date),
    fetchImpl,
  );
}

export function loadReport(fetchImpl = fetch) {
  return loadOrSample('type=report', (d) => d && typeof d.groups === 'object', () => MOCK_REPORT, fetchImpl);
}

export function loadBranchStats(fetchImpl = fetch) {
  return loadOrSample('type=branchstats', (d) => Array.isArray(d), () => MOCK_BRANCHSTATS, fetchImpl);
}

/**
 * 指定個股的承接力／倒貨壓力／當沖風險（清單上的用原訊號，其他自選試算）。
 * 失敗回 { error }，畫面只是不顯示分數。
 */
export async function fetchScores(date, codes, fetchImpl = fetch) {
  if (!date || !codes?.length) return { data: [] };
  try {
    const { data, notFound } = await getJson(`${BASE}?date=${encodeURIComponent(date)}&type=scores&codes=${codes.slice(0, 40).join(',')}`, fetchImpl);
    if (notFound || !Array.isArray(data)) return { data: [] };
    return { data };
  } catch (err) {
    return { error: String(err?.message ?? err) };
  }
}

/** 某天的觀察分點進出（branchDaily rows）。404＝這天沒有資料。 */
export function loadBranchDay(date, fetchImpl = fetch) {
  return loadOrSample(`date=${encodeURIComponent(date)}&type=branches`, (d) => Array.isArray(d), () => mockBranchDay(date), fetchImpl);
}

export function sampleBranchDay(date) {
  return mockBranchDay(date);
}
