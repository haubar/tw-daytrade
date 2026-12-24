<template>
  <main class="vc">
    <header class="vc-head">
      <h1>驗證中心</h1>
      <p class="vc-lede">系統的每一個預測都會對答案。這一頁把全部的長期成績放在一起，用同一種方式比較。</p>
      <nav class="vc-nav">
        <a href="/">← 回首頁</a>
        <a href="/nextday.html">隔日沖清單</a>
      </nav>
    </header>

    <p v-if="loading" class="vc-note" role="status">讀取中…</p>

    <template v-else>
      <section v-if="top" class="vc-headline" :class="top.winning ? 'is-win' : 'is-loss'">
        <span class="vc-icon" aria-hidden="true">{{ top.winning ? '✓' : '!' }}</span>
        <p>{{ top.text }}</p>
      </section>

      <!-- 一、隔天買賣類：同一種格式比較 -->
      <section class="vc-section">
        <h2>隔天就出場的預測</h2>
        <p class="vc-note">
          每一列都是「照著做、隔天就出場」的長期成績，已扣掉手續費和稅。
          <strong>平均</strong>容易被少數大賺或大賠拉走，所以一起看<strong>中位數</strong>（把每次結果排好、正中間那一次）。
        </p>
        <div class="vc-rows">
          <article v-for="r in compareRows" :key="r.id" class="vc-row" :class="{ 'is-ref': r.reference }">
            <div class="vc-row-head">
              <h3>{{ r.name }}</h3>
              <span class="vc-period">{{ r.from }} ～ {{ r.to }}</span>
            </div>
            <dl class="vc-stats">
              <div><dt>進場次數</dt><dd class="vc-num">{{ r.n.toLocaleString('en-US') }}</dd></div>
              <div><dt>平均每次</dt><dd class="vc-num" :class="tone(r.avg)">{{ fmtPct(r.avg) }}</dd></div>
              <div><dt>中位數</dt><dd class="vc-num" :class="tone(r.median)">{{ fmtPct(r.median) }}</dd></div>
              <div><dt>賺的比例</dt><dd class="vc-num">{{ r.winRate == null ? '—' : `${r.winRate.toFixed(1)}%` }}</dd></div>
            </dl>
            <p v-if="r.stopped != null && r.n" class="vc-plain">
              其中 {{ r.stopped.toLocaleString('en-US') }} 次（{{ Math.round((r.stopped / r.n) * 100) }}%）打到停損出場。
            </p>
            <p class="vc-plain">
              每投入 1 萬元，平均每次約 <strong :class="tone(r.avg)">{{ fmtYuan(per10k(r.avg)) }}</strong>。
              <template v-if="r.control && r.control.avg != null">
                同期間{{ r.control.name }}平均每次 {{ fmtPct(r.control.avg) }}，
                {{ r.avg > r.control.avg ? '比對照組好一些，但好不代表會賺。' : '沒有比對照組好。' }}
              </template>
            </p>
            <p v-if="!r.reference" class="vc-verdict" :class="`is-${verdictOf(r).tone}`">
              <span aria-hidden="true">{{ ICON[verdictOf(r).tone] }}</span> {{ verdictOf(r).text }}
            </p>
            <p v-else class="vc-verdict is-muted">對照組只用來比較，不是預測</p>
            <a class="vc-more" :href="r.group === 'nextday' ? '/nextday.html#report' : '/#screening'">看細節 →</a>
          </article>
        </div>
        <p v-for="e in errors" :key="e" class="vc-error" role="alert">{{ e }}</p>
      </section>

      <!-- 二、逐月圖 -->
      <section class="vc-section">
        <h2>每個月的成績</h2>
        <p class="vc-note">長條是當月「平均每次」賺賠多少（已扣成本）。在 0 以上代表那個月平均有賺。滑過或用 Tab 鍵選月份可以看次數。</p>
        <MonthlyBars
          v-if="ndRows.length"
          title="隔日沖：系統建議要做的做多 vs 對照組"
          :series="[{ id: 'nd-actionable', name: '建議要做的做多', color: '--series-1' }, { id: 'nd-control', name: '對照組', color: '--series-2' }]"
          :rows="ndRows"
        />
        <p v-else-if="nd" class="vc-note vc-box">隔日沖的逐月資料下一次對答案（交易日晚上）後才會出現。</p>
        <MonthlyBars
          v-if="ffRows.length"
          title="首頁觀察榜：隔天開盤進場、收盤出場"
          :note="`回測資料從 ${ffFrom} 開始。`"
          :series="[{ id: 'ff-long', name: '做多', color: '--series-1' }, { id: 'ff-short', name: '放空', color: '--series-2' }]"
          :rows="ffRows"
        />
      </section>

      <!-- 三、趨勢標籤：期間不同、沒有對照組，分開列 -->
      <section v-if="trend.length" class="vc-section">
        <h2>趨勢參考標籤（看 20 個交易日後）</h2>
        <p class="vc-note">標籤不是買賣建議，所以只看貼上標籤後 20 個交易日的漲跌（收盤對收盤，<strong>沒有扣成本、也沒有跟大盤比</strong>），不下賺賠結論。</p>
        <div class="vc-scroll">
          <table class="vc-trend">
            <thead><tr><th>標籤</th><th>次數</th><th>平均</th><th>中位數</th></tr></thead>
            <tbody>
              <tr v-for="t in trend" :key="t.key">
                <td>{{ t.name }}</td>
                <td class="vc-num">{{ t.n }}</td>
                <td class="vc-num" :class="tone(t.avg)">{{ fmtPct(t.avg) }}</td>
                <td class="vc-num" :class="tone(t.median)">{{ fmtPct(t.median) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="vc-note">平均和中位數差很多時，代表少數幾檔大漲拉高了平均，多數標到的股票沒有漲那麼多。</p>
      </section>

      <!-- 四、怎麼看 -->
      <section class="vc-section">
        <h2>怎麼看這一頁</h2>
        <dl class="vc-glossary">
          <dt>平均每次</dt><dd>所有進場結果加起來除以次數。少數一次大賺或大賠就會拉動它。</dd>
          <dt>中位數</dt><dd>把每次結果由小排到大，正中間那一次。比平均更能代表「通常會怎樣」。</dd>
          <dt>賺的比例</dt><dd>扣完成本後有賺的次數占多少。</dd>
          <dt>對照組</dt><dd>用同樣的進出場規則，但不經過系統挑選的股票。系統要比對照組好，才代表挑股有用。</dd>
          <dt>次數不夠</dt><dd>不到 {{ MIN_SAMPLE }} 次進場時，結果很容易是運氣，先不下結論。</dd>
        </dl>
        <p class="vc-note">
          個股勝率排行用的是首頁觀察榜同一份回測，所以不另外列。
          資料：首頁觀察榜回測（最多保留約一年）{{ ff ? `、更新 ${fmtTime(ff.generatedAt)}` : '' }}；
          隔日沖報表{{ nd ? `（成本 ${nd.costPct}%、更新 ${fmtTime(nd.generatedAt)}）` : '' }}。
        </p>
      </section>
    </template>
  </main>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import MonthlyBars from './components/MonthlyBars.vue';
import {
  MIN_SAMPLE, fmtPct, fmtYuan, fourFactorSummary, headline, mergeMonthly, nextdaySummary, per10k, trendSummary, verdictOf,
} from './lib/summary.js';

const ICON = { win: '✓', loss: '✕', warn: '!', muted: '…' };
const loading = ref(true);
const errors = ref([]);
const nd = ref(null);
const ndReport = ref(null);
const ff = ref(null);

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

onMounted(async () => {
  const [rep, hist] = await Promise.allSettled([
    getJson('/.netlify/functions/nextday-data?type=report'),
    getJson('/.netlify/functions/history-index'),
  ]);
  if (rep.status === 'fulfilled') {
    ndReport.value = rep.value;
    nd.value = nextdaySummary(rep.value);
  } else errors.value.push('隔日沖報表暫時讀不到，這一頁沒有列出隔日沖的成績（不代表是 0）。');
  if (hist.status === 'fulfilled') ff.value = { ...fourFactorSummary(hist.value), generatedAt: hist.value.generatedAt };
  else errors.value.push('首頁觀察榜回測暫時讀不到，這一頁沒有列出它的成績（不代表是 0）。');
  loading.value = false;
});

const compareRows = computed(() => [...(nd.value?.rows ?? []), ...(ff.value?.rows ?? [])]);
const top = computed(() => headline(compareRows.value));
const ndRows = computed(() => {
  const m = nd.value?.monthly;
  return m?.['nd-actionable'] ? mergeMonthly({ 'nd-actionable': m['nd-actionable'], 'nd-control': m['nd-control'] }) : [];
});
const ffRows = computed(() => (ff.value ? mergeMonthly({ 'ff-long': ff.value.monthly['ff-long'], 'ff-short': ff.value.monthly['ff-short'] }) : []));
const ffFrom = computed(() => ff.value?.rows.find((r) => r.id === 'ff-long')?.from ?? '');
const trend = computed(() => trendSummary(ndReport.value));

const tone = (v) => (v == null || v === 0 ? '' : v > 0 ? 'is-up' : 'is-down');
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '—');
</script>
