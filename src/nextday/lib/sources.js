// src/nextday/lib/sources.js
// 當天資料來源有沒有抓齊：把索引裡的 missing（來源代號）翻成白話，給頁面上的警示用。

import branchesConfig from '../../../config/branches.json' with { type: 'json' };

const BRANCH_NAMES = Object.fromEntries(branchesConfig.branches.map((b) => [`branch-${b.a}-${b.b}`, b.name]));

const LABELS = {
  twseQuotes: '上市股價', tpexQuotes: '上櫃股價',
  twseInsti: '上市三大法人', tpexInsti: '上櫃三大法人',
  twseMargin: '上市融資融券', tpexMargin: '上櫃融資融券',
  twseDayTrade: '上市當沖', tpexDayTrade: '上櫃當沖',
  twseDisposal: '上市處置股', tpexDisposal: '上櫃處置股',
  twseNotice: '上市注意股', tpexAttention: '上櫃注意股',
  taiexHistory: '加權指數',
  twseMainForceRank: '上市主力排行', tpexMainForceRank: '上櫃主力排行',
};

/** 來源代號 → 白話名稱。分點用 config/branches.json 的名稱。 */
export function sourceLabel(id) {
  if (BRANCH_NAMES[id]) return `分點 ${BRANCH_NAMES[id]}`;
  return LABELS[id] ?? id;
}

/** 台灣時間的日期與時:分。 */
function taipeiNow(now) {
  const t = new Date(now.getTime() + 8 * 3600 * 1000).toISOString();
  return { date: t.slice(0, 10), hm: t.slice(11, 16) };
}

// 最後一次自動補抓是 23:30（nextday-safety-collect），23:45 重算訊號
const LAST_RETRY_HM = '23:45';
// 18:30 第一輪通常就抓得到的來源，19:00 後還缺就當成「抓不到」；其他（融資券、當沖、注意股等）晚上才陸續公布
const EARLY_DEADLINE_HM = '19:00';
const LATE_SOURCES = new Set(['twseMargin', 'tpexMargin', 'twseDayTrade', 'tpexDayTrade', 'twseNotice', 'tpexAttention', 'twseDisposal', 'tpexDisposal']);

/**
 * 某一天的資料來源警示；資料齊全或休市回 null。
 * failed：確定抓不到的來源（過去的日子全部算；今天則是早該有卻沒有的，或過了最後一次補抓）。
 * pending：今天還沒公布、晚上會再抓的來源。
 * @param {string} date
 * @param {object|undefined} entry  索引裡這一天的資料（tradingDay、complete、missing）
 * @param {Date} [now]
 */
export function sourceAlert(date, entry, now = new Date()) {
  if (!entry || entry.tradingDay === false || entry.complete !== false) return null;
  const missing = Array.isArray(entry.missing) ? entry.missing : [];
  if (!missing.length) return null;
  const t = taipeiNow(now);
  const today = date === t.date && t.hm < LAST_RETRY_HM;
  const isPending = (id) => today && (LATE_SOURCES.has(id) || t.hm < EARLY_DEADLINE_HM);
  const failed = missing.filter((id) => !isPending(id));
  const pending = missing.filter(isPending);
  return {
    today,
    failed: failed.map(sourceLabel),
    pending: pending.map(sourceLabel),
    branchMissing: missing.some((id) => id.startsWith('branch-')),
    noSignals: entry.signals?.count === 0,
  };
}

// 與 netlify/functions/lib/nextday/sources/fubon.mjs 的 DJ_HOST_NAMES 相同（前端不引用後端檔）
const HOST_NAMES = {
  'https://fubon-ebrokerdj.fbs.com.tw': '富邦',
  'https://stockchannelnew.sinotrade.com.tw': '永豐金',
  'https://concords.moneydj.com': '康和',
  'https://kgieworld.moneydj.com': '凱基',
  'https://newjust.masterlink.com.tw': '元富',
  'https://djinfo.cathaysec.com.tw': '國泰',
};
const hostName = (h) => HOST_NAMES[h] ?? h;

/**
 * 這一天有沒有資料是從備用站（其他券商的同款 MoneyDJ 頁面）抓的；沒有回 null。
 * entry.backup：收集時改用備用站的來源；entry.signals.zcoBackupHosts：計分抓集中度時用到的備用站。
 */
export function backupNote(entry) {
  const backup = Array.isArray(entry?.backup) ? entry.backup : [];
  const zco = entry?.signals?.zcoBackupHosts ?? [];
  if (!backup.length && !zco.length) return null;
  const hosts = [...new Set([...backup.map((b) => b.host), ...zco])].map(hostName);
  return { hosts, labels: backup.map((b) => sourceLabel(b.id)), concentration: zco.length > 0 };
}
