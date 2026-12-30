import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceAlert, sourceLabel } from '../../src/nextday/lib/sources.js';

const entry = { tradingDay: true, complete: false, missing: ['twseMainForceRank', 'branch-9200-9268'], signals: { count: 0 } };

test('來源代號翻成白話，分點用名稱', () => {
  assert.equal(sourceLabel('branch-9200-9268'), '分點 凱基-台北');
  assert.equal(sourceLabel('tpexMargin'), '上櫃融資融券');
  assert.equal(sourceLabel('unknownX'), 'unknownX');
});

test('資料齊全、休市、沒有缺的來源都不警示', () => {
  assert.equal(sourceAlert('2026-12-29', { tradingDay: true, complete: true, missing: [] }), null);
  assert.equal(sourceAlert('2026-12-25', { tradingDay: false, complete: false, missing: [] }), null);
  assert.equal(sourceAlert('2026-12-29', undefined), null);
});

test('今天：分點 19:00 後還缺算抓不到，融資券算還沒公布；過了 23:45 或過去的日子全部算抓不到', () => {
  const e = { ...entry, missing: ['twseMargin', 'branch-9200-9268'] };
  const at = (hm) => new Date(`2026-12-30T${hm}:00+08:00`);
  let a = sourceAlert('2026-12-30', e, at('18:40'));
  assert.deepEqual([a.failed, a.pending], [[], ['上市融資融券', '分點 凱基-台北']]);
  a = sourceAlert('2026-12-30', e, at('22:40'));
  assert.deepEqual([a.failed, a.pending], [['分點 凱基-台北'], ['上市融資融券']]);
  assert.equal(a.today, true);
  assert.equal(a.branchMissing, true);
  assert.equal(a.noSignals, true);
  a = sourceAlert('2026-12-30', e, at('23:50'));
  assert.deepEqual([a.failed, a.pending, a.today], [['上市融資融券', '分點 凱基-台北'], [], false]);
  a = sourceAlert('2026-12-29', e, at('10:00'));
  assert.equal(a.pending.length, 0);
});

test('backupNote：列出用了哪個備用站、哪些來源；沒用備用站回 null', async () => {
  const { backupNote } = await import('../../src/nextday/lib/sources.js');
  assert.equal(backupNote({ backup: [] }), null);
  assert.equal(backupNote(undefined), null);
  const n = backupNote({
    backup: [{ id: 'branch-9200-9268', host: 'https://stockchannelnew.sinotrade.com.tw' }, { id: 'twseMainForceRank', host: 'https://stockchannelnew.sinotrade.com.tw' }],
    signals: { zcoBackupHosts: ['https://concords.moneydj.com'] },
  });
  assert.deepEqual(n, { hosts: ['永豐金', '康和'], labels: ['分點 凱基-台北', '上市主力排行'], concentration: true });
});
