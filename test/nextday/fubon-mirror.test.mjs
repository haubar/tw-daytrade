// 富邦整站 410 時改抓其他券商的同款 MoneyDJ 頁面（djFetch 依序備援）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { djFetch, FUBON_HOSTS, resetDjHost } from '../../netlify/functions/lib/nextday/sources/fubon.mjs';

const resp = (status) => ({ ok: status >= 200 && status < 300, status });

test('第一個站失敗就換下一個，之後先試成功的那個', async () => {
  resetDjHost();
  const calls = [];
  const fetchImpl = async (url) => { calls.push(url); return url.startsWith(FUBON_HOSTS[0]) ? resp(410) : resp(200); };
  const r = await djFetch(`${FUBON_HOSTS[0]}/z/zg/zgk.djhtm?A=F`, { fetchImpl, timeoutMs: 1000 });
  assert.equal(r.status, 200);
  assert.deepEqual(calls, [`${FUBON_HOSTS[0]}/z/zg/zgk.djhtm?A=F`, `${FUBON_HOSTS[1]}/z/zg/zgk.djhtm?A=F`]);
  calls.length = 0;
  await djFetch(`${FUBON_HOSTS[0]}/z/x.djhtm`, { fetchImpl, timeoutMs: 1000 });
  assert.deepEqual(calls, [`${FUBON_HOSTS[1]}/z/x.djhtm`]);
  resetDjHost();
});

test('全部失敗回傳最後一個回應；逾時不換站', async () => {
  resetDjHost();
  let n = 0;
  const r = await djFetch(`${FUBON_HOSTS[0]}/z/a`, { fetchImpl: async () => { n++; return resp(410); }, timeoutMs: 1000 });
  assert.equal(r.status, 410);
  assert.equal(n, FUBON_HOSTS.length);
  n = 0;
  const timeout = Object.assign(new Error('timeout'), { name: 'TimeoutError' });
  await assert.rejects(djFetch(`${FUBON_HOSTS[0]}/z/a`, { fetchImpl: async () => { n++; throw timeout; }, timeoutMs: 1000 }), /timeout/);
  assert.equal(n, 1);
  // 逾時之後，下一次請求從下一個站開始
  const calls = [];
  await djFetch(`${FUBON_HOSTS[0]}/z/b`, { fetchImpl: async (u) => { calls.push(u); return resp(200); }, timeoutMs: 1000 });
  assert.deepEqual(calls, [`${FUBON_HOSTS[1]}/z/b`]);
  resetDjHost();
});
