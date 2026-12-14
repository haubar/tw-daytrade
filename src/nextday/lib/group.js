// src/nextday/lib/group.js
// 依類股分組（純函式）。輸入是已排序的清單：
// - 組內維持原排序
// - 各組依組內第一檔（最佳的一檔）在原清單的位置排序
// - 沒有產業別的歸「未分類」

export const UNCLASSIFIED = '未分類';

export function groupByIndustry(sortedSignals) {
  const groups = new Map();
  for (const s of sortedSignals ?? []) {
    const key = s?.industry || UNCLASSIFIED;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  return [...groups.entries()].map(([industry, signals]) => ({ industry, signals }));
}
