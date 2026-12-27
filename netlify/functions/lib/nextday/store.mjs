// netlify/functions/lib/nextday/store.mjs
// 隔日沖模組專用的 Netlify Blobs store（名稱 `nextday`），不碰現有 store。

import { getStore } from '@netlify/blobs';

export const STORE_NAME = 'nextday';

export const keys = {
  index: 'index/dates.json',
  companies: 'ref/companies.json',
  supplement: 'ref/zco0-supplement.json',
  report: 'ref/report.json',
  reportCache: 'ref/report-cache.json',
  trendReturns: 'ref/trend-returns.json',
  status: (date) => `day/${date}/status.json`,
  part: (date, id) => `day/${date}/part/${id}.json`,
  raw: (date, name) => `day/${date}/raw/${name}`,
  stocks: (date) => `day/${date}/stocks.json`,
  lite: (date) => `day/${date}/lite.json`,
  branches: (date) => `day/${date}/branches.json`,
  market: (date) => `day/${date}/market.json`,
  signals: (date) => `day/${date}/signals.json`,
  outcomes: (date) => `day/${date}/outcomes.json`,
  holdings: (date) => `day/${date}/holdings.json`,
  watch: (date, code) => `watch/${date}/${code}.json`,
};

/**
 * 在 Netlify 函式內直接用 getStore；本機腳本需提供 siteID 與 token（環境變數）。
 * consistency 'strong' 讓排程連續兩次執行讀得到前一次寫入。
 */
export function nextdayStore({ siteID, token } = {}) {
  if (siteID && token) return getStore({ name: STORE_NAME, siteID, token, consistency: 'strong' });
  return getStore({ name: STORE_NAME, consistency: 'strong' });
}

/** 測試與本機試跑用的記憶體 store，介面與 Netlify Blobs 相同的子集。 */
export function memoryStore() {
  const data = new Map();
  return {
    data,
    async get(key, { type } = {}) {
      if (!data.has(key)) return null;
      const v = data.get(key);
      return type === 'json' ? JSON.parse(v) : v;
    },
    async set(key, value) {
      data.set(key, String(value));
    },
    async setJSON(key, value) {
      data.set(key, JSON.stringify(value));
    },
    async list({ prefix = '' } = {}) {
      return { blobs: [...data.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) };
    },
  };
}
