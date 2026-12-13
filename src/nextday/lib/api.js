// src/nextday/lib/api.js
// 讀 nextday-data。端點出錯（連不上、5xx、400、非 JSON）時改用範例資料並回 sample: true；
// 回 404 代表該日沒有訊號，回 empty: true，不改用範例資料。

import { MOCK_CONFIG, MOCK_INDEX, mockDay } from '../mock/index.js';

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
