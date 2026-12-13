// netlify/functions/lib/nextday/sources/http.mjs
// 隔日沖模組共用的抓取工具：逾時、固定 UA、可注入 fetch（測試用）。

const UA = 'Mozilla/5.0 (personal research; low frequency)';

export async function fetchBytes(url, { fetchImpl = fetch, timeoutMs = 20000 } = {}) {
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json, text/html;q=0.9, */*;q=0.8' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} (${url})`);
  return new Uint8Array(await res.arrayBuffer());
}

export async function fetchJson(url, opts) {
  const bytes = await fetchBytes(url, opts);
  const text = new TextDecoder('utf-8').decode(bytes);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`回應不是 JSON (${url})：${text.slice(0, 120)}`);
  }
}

/** "1,234" → 1234；空字串、"--"、"-" 等回 null（不補 0）。 */
export function num(value) {
  if (value === null || value === undefined) return null;
  const cleaned = String(value).replace(/<[^>]*>/g, '').replace(/,/g, '').trim();
  if (cleaned === '' || /^-+$/.test(cleaned) || cleaned === 'X') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** 民國或西元日期字串 → YYYY-MM-DD。接受 "115/12/11"、"1151211"、"20261211"。 */
export function toIsoDate(value) {
  const s = String(value ?? '').trim();
  let m = s.match(/^(\d{2,3})\/(\d{1,2})\/(\d{1,2})$/);
  if (m) return `${Number(m[1]) + 1911}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{3})(\d{2})(\d{2})$/);
  if (m) return `${Number(m[1]) + 1911}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

export const compactDate = (iso) => iso.replaceAll('-', '');
export const slashDate = (iso) => iso.replaceAll('-', '/');

export function round(value, digits = 2) {
  if (value === null || !Number.isFinite(value)) return null;
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}
