<template>
  <section class="space-y-4">
    <Message v-if="empty" severity="secondary">這天沒有觀察分點的進出資料。</Message>
    <p v-else-if="!cards.length" class="text-sm text-mute">讀取中…</p>
    <template v-else>
      <p class="text-sm text-mute">
        每個觀察分點這天買最多、賣最多的股票（各前 {{ TOP }} 名，依金額排；只有張數的用收盤價換算，標「約」）。
        有標「S1 做多／S2 放空／其他」的，代表也在這天的清單裡，點一下可以跳到那張卡片。
      </p>
      <!-- 個股分點整理：≥ 3 家觀察分點一起大買或一起大賣（只看同方向） -->
      <Card :pt="{ body: { class: 'p-4 sm:p-5 gap-0' } }">
        <template #content>
          <h3 class="text-lg font-bold"><i class="pi pi-sitemap mr-1.5 text-sm" aria-hidden="true" />個股分點整理</h3>
          <p class="mt-1 text-sm text-mute">
            {{ cards.length }} 家觀察分點裡，有 {{ MIN_OVERLAP }} 家以上<strong class="text-paper">一起</strong>把同一檔列在「大買」前 {{ TOP }} 名（或一起列在「大賣」前 {{ TOP }} 名）。
            分數是這天收盤後算的；不在清單上的用同一套條件試算。
          </p>
          <section v-for="g in groups" :key="g.side" class="mt-4">
            <h4 class="text-base font-bold" :class="g.tone">{{ g.title }}（{{ g.rows.length }} 檔）</h4>
            <p v-if="!g.rows.length" class="mt-1 text-sm text-mute">這天沒有。</p>
            <div v-else class="mt-2 overflow-x-auto">
              <table class="nd-ov w-full text-sm">
                <thead>
                  <tr>
                    <th scope="col">股票</th>
                    <th scope="col" class="text-right">收盤</th>
                    <th scope="col" class="text-right">分點</th>
                    <th scope="col" class="text-right">承接力</th>
                    <th scope="col" class="text-right">倒貨壓力</th>
                    <th scope="col" class="text-right">當沖風險</th>
                  </tr>
                </thead>
                <tbody>
                  <template v-for="r in g.rows" :key="r.code">
                    <tr class="nd-ov-main">
                      <th scope="row">
                        <a
                          :href="buildStockViewUrl(r.code)"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="text-(--nd-accent) underline-offset-2 hover:underline"
                          :title="`在 stock_view 看 ${r.code} ${r.name ?? ''} 的圖表`"
                          ><span class="font-mono">{{ r.code }}</span><span class="block whitespace-nowrap sm:ml-1 sm:inline">{{ r.name }}</span></a
                        >
                        <button
                          v-if="index.get(r.code)"
                          type="button"
                          class="ml-1.5 cursor-pointer align-middle"
                          :aria-label="`跳到每日清單的 ${r.code} ${r.name}（${index.get(r.code).label}）`"
                          @click="$emit('jump', r.code)"
                        >
                          <Tag :value="index.get(r.code).label" :severity="TAB_SEVERITY[index.get(r.code).tab]" class="text-xs" />
                        </button>
                      </th>
                      <td class="text-right font-mono whitespace-nowrap" :class="tone(r.changePct)">
                        {{ fmtPrice(r.close) }}<span class="block text-xs">{{ fmtPct(r.changePct) }}</span>
                      </td>
                      <td class="text-right whitespace-nowrap">
                        <span class="font-bold" :class="g.tone">{{ r.count }} 家</span>
                        <span v-if="r.amountK !== null" class="block font-mono text-xs">{{ fmtAmtK(r.amountK) }}</span>
                      </td>
                      <td class="text-right font-mono font-bold" :class="SCORE_TONE[scoreOf(r.code, 'support')]">{{ score(r.code, 'support') }}</td>
                      <td class="text-right font-mono font-bold" :class="SCORE_TONE[scoreOf(r.code, 'pressure')]">{{ score(r.code, 'pressure') }}</td>
                      <td class="text-right font-mono font-bold whitespace-nowrap" :class="SCORE_TONE[scoreOf(r.code, 'risk')]">
                        {{ score(r.code, 'risk') }}<span v-if="scores.get(r.code)?.riskLevel" class="ml-1 text-xs font-normal">{{ riskLabel(scores.get(r.code).riskLevel) }}</span>
                      </td>
                    </tr>
                    <tr class="nd-ov-sub">
                      <td colspan="6">
                        <span v-for="(it, i) in r.items" :key="it.name"><span v-if="i" class="text-mute">・</span>{{ it.name }} <span :class="g.tone">{{ it.amount }}</span></span>
                        <span v-if="r.others.length" class="text-mute">（另 {{ r.others.length }} 家{{ g.side === 'buy' ? '賣' : '買' }}：{{ r.others.map((o) => o.name).join('、') }}）</span>
                      </td>
                    </tr>
                  </template>
                </tbody>
              </table>
            </div>
          </section>
          <p class="mt-3 text-xs text-mute">
            <template v-if="scoresState === 'loading'">分數讀取中…</template>
            <template v-else-if="scoresState === 'error'">分數暫時讀不到，只列分點。</template>
            <template v-else>分數顏色：承接力藍＝夠（≥ {{ labels?.supportHigh ?? 50 }}）、黃＝不夠；倒貨壓力黃＝≥ {{ labels?.s2PressureMin ?? 50 }}、紅＝≥ {{ labels?.pressureHigh ?? 70 }}；當沖風險依低／中／高。</template>
          </p>
        </template>
      </Card>

      <Card v-for="c in cards" :key="c.branchId" :pt="{ body: { class: 'p-4 sm:p-5 gap-0' } }">
        <template #content>
          <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3 class="text-lg font-bold">{{ c.name }}</h3>
            <span class="text-sm text-mute">
              回吐率 <span class="font-mono text-paper">{{ fmtRate(c.rate) }}</span>
              <span v-if="c.samples != null"> · 樣本 <span class="font-mono">{{ fmtInt(c.samples) }}</span> 次</span>
            </span>
            <FlagList :flags="c.flags" />
          </div>
          <!-- 電腦兩欄並排；手機上下排 -->
          <div class="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div v-for="col in COLUMNS" :key="col.key">
              <h4 class="mb-1 text-sm font-bold" :class="col.tone">{{ col.label }}</h4>
              <p v-if="!c[col.key].length" class="text-sm text-mute">這天沒有{{ col.label }}。</p>
              <ul v-else class="divide-y divide-hairline text-sm">
                <li v-for="r in c[col.key]" :key="r.code" class="flex items-center gap-2 py-2">
                  <a
                    :href="buildStockViewUrl(r.code)"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="flex min-w-0 items-center gap-2 text-(--nd-accent) underline-offset-2 hover:underline"
                    :title="`在 stock_view 看 ${r.code} ${r.name ?? ''} 的圖表`"
                    ><span class="font-mono">{{ r.code }}</span><span class="min-w-0 truncate">{{ r.name }}</span></a
                  >
                  <button
                    v-if="index.get(r.code)"
                    type="button"
                    class="shrink-0 cursor-pointer"
                    :aria-label="`跳到每日清單的 ${r.code} ${r.name}（${index.get(r.code).label}）`"
                    @click="$emit('jump', r.code)"
                  >
                    <Tag :value="index.get(r.code).label" :severity="TAB_SEVERITY[index.get(r.code).tab]" class="text-xs" />
                  </button>
                  <span class="ml-auto shrink-0 text-right font-mono text-xs sm:text-sm" :class="col.tone">{{ netLabel(r) }}</span>
                  <span class="w-24 shrink-0 text-right font-mono font-bold leading-tight" :class="tone(r.changePct)">
                    <span class="block">{{ fmtPrice(r.close) }}</span>
                    <span class="block text-xs">{{ fmtPct(r.changePct) }}</span>
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </template>
      </Card>
    </template>
  </section>
</template>

<script setup>
import { computed, inject, ref, watch } from 'vue';
import Card from 'primevue/card';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import FlagList from './FlagList.vue';
import { changeTone, fmtAmtK, fmtInt, fmtPct, fmtPrice, fmtRate, riskLabel, scoreTone } from '../lib/format.js';
import { branchDayCards, netLabel, sameSideStocks, signalIndex } from '../lib/branches.js';
import { fetchScores } from '../lib/api.js';
import { buildStockViewUrl } from '../../config.js';

const props = defineProps({ rows: Array, stats: Array, signals: Array, empty: Boolean, date: String, sample: Boolean });
defineEmits(['jump']);

const TOP = 10;
/** 個股分點整理：至少幾家觀察分點一起列在大買（或一起列在大賣）名單（2026-12-25 克拉克指定 3 家、只看同方向） */
const MIN_OVERLAP = 3;
// 台股慣例：買（紅）、賣（綠）
const COLUMNS = [
  { key: 'buys', label: '大買', tone: 'text-surge' },
  { key: 'sells', label: '大賣', tone: 'text-ebb' },
];
// 策略 Tag 用中性色，避免和買紅賣綠混在一起
const TAB_SEVERITY = { S1: 'info', S2: 'warn', OTHER: 'secondary' };
const cards = computed(() => branchDayCards(props.rows, props.stats, TOP));
const index = computed(() => signalIndex(props.signals));
const sameSide = computed(() => sameSideStocks(cards.value, MIN_OVERLAP));
// 台股慣例：一起買紅、一起賣綠
const groups = computed(() => [
  { side: 'buy', title: '一起大買', tone: 'text-surge', rows: sameSide.value.buys },
  { side: 'sell', title: '一起大賣', tone: 'text-ebb', rows: sameSide.value.sells },
]);

// 分數：這天收盤後的承接力／倒貨壓力／當沖風險（範例資料時不讀）
const config = inject('ndConfig', ref(null));
const labels = computed(() => config.value?.labels);
const scores = ref(new Map());
const scoresState = ref('idle');
watch(
  () => [props.date, props.sample, [...sameSide.value.buys, ...sameSide.value.sells].map((r) => r.code).join(',')],
  async ([d, sample, codeList]) => {
    scores.value = new Map();
    if (!d || sample || !codeList) return (scoresState.value = 'idle');
    scoresState.value = 'loading';
    const r = await fetchScores(d, codeList.split(','));
    if (d !== props.date) return; // 讀取期間換了日期
    scoresState.value = r.error ? 'error' : 'done';
    scores.value = new Map((r.data ?? []).filter((x) => x.available).map((x) => [x.code, x]));
  },
  { immediate: true },
);
const SCORE_TONE = { good: 'text-(--nd-accent)', warn: 'text-gold', danger: 'text-surge' };
const scoreOf = (code, kind) => {
  const x = scores.value.get(code);
  return x ? scoreTone(kind, x[kind], { labels: labels.value, riskLevel: x.riskLevel }) : null;
};
const score = (code, kind) => {
  const v = scores.value.get(code)?.[kind];
  return typeof v === 'number' ? v.toFixed(1) : scoresState.value === 'loading' ? '…' : '—';
};
const TONE = { up: 'text-surge', down: 'text-ebb', flat: 'text-mute' };
const tone = (v) => TONE[changeTone(v)];
</script>

<style scoped>
.nd-ov th,
.nd-ov td {
  padding: 8px 8px 2px 0;
  text-align: left;
  vertical-align: top;
}
.nd-ov .text-right {
  text-align: right;
}
.nd-ov thead th {
  padding-top: 0;
  font-weight: 400;
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
  white-space: nowrap;
}
.nd-ov-main th,
.nd-ov-main td {
  border-top: 1px solid var(--p-content-border-color);
  font-weight: 700;
}
.nd-ov-sub td {
  padding: 0 0 8px;
  font-size: 0.75rem;
  line-height: 1.5;
}
</style>
