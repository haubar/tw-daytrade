<template>
  <section class="space-y-4">
    <Message v-if="empty" severity="secondary">這天沒有觀察分點的進出資料。</Message>
    <p v-else-if="!cards.length" class="text-sm text-mute">讀取中…</p>
    <template v-else>
      <p class="text-sm text-mute">
        每個觀察分點這天買最多、賣最多的股票（各前 {{ TOP }} 名，依金額排；只有張數的用收盤價換算，標「約」）。
        有標「S1 做多／S2 放空／其他」的，代表也在這天的清單裡，點一下可以跳到那張卡片。
      </p>
      <!-- 個股分點整理：同一檔在 ≥ 3 家觀察分點的大買／大賣名單裡 -->
      <Card :pt="{ body: { class: 'p-4 sm:p-5 gap-0' } }">
        <template #content>
          <h3 class="text-lg font-bold"><i class="pi pi-sitemap mr-1.5 text-sm" aria-hidden="true" />個股分點整理</h3>
          <p class="mt-1 text-sm text-mute">
            同一檔股票在 {{ cards.length }} 家觀察分點裡，有 {{ MIN_OVERLAP }} 家以上出現在下面的「大買」或「大賣」前 {{ TOP }} 名，就列在這裡。
            家數多、又是同方向的，代表隔日沖券商一起進出。
          </p>
          <p v-if="!overlaps.length" class="mt-3 text-sm text-mute">這天沒有股票同時出現在 {{ MIN_OVERLAP }} 家以上的名單裡。</p>
          <ul v-else class="mt-2 divide-y divide-hairline text-sm">
            <li v-for="s in overlaps" :key="s.code" class="py-2.5">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <a
                  :href="buildStockViewUrl(s.code)"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="flex items-center gap-2 font-bold text-(--nd-accent) underline-offset-2 hover:underline"
                  :title="`在 stock_view 看 ${s.code} ${s.name ?? ''} 的圖表`"
                  ><span class="font-mono">{{ s.code }}</span><span>{{ s.name }}</span></a
                >
                <span class="font-mono font-bold" :class="tone(s.changePct)">{{ fmtPrice(s.close) }} {{ fmtPct(s.changePct) }}</span>
                <button
                  v-if="index.get(s.code)"
                  type="button"
                  class="cursor-pointer"
                  :aria-label="`跳到每日清單的 ${s.code} ${s.name}（${index.get(s.code).label}）`"
                  @click="$emit('jump', s.code)"
                >
                  <Tag :value="index.get(s.code).label" :severity="TAB_SEVERITY[index.get(s.code).tab]" class="text-xs" />
                </button>
                <span class="ml-auto font-bold">
                  {{ s.count }} 家：<span v-if="s.buyCount" class="text-surge">買 {{ s.buyCount }}</span><span v-if="s.buyCount && s.sellCount">・</span><span v-if="s.sellCount" class="text-ebb">賣 {{ s.sellCount }}</span>
                </span>
              </div>
              <p class="mt-1 text-xs leading-relaxed">
                <template v-for="(it, i) in s.items" :key="it.name + it.verb">
                  <span v-if="i" class="text-mute"> · </span>{{ it.name }} <span :class="it.verb === '買' ? 'text-surge' : 'text-ebb'">{{ it.verb }} {{ it.amount }}</span>
                </template>
                <span v-if="s.netAmtK !== null" class="text-mute">（合計淨{{ s.netAmtK >= 0 ? '買' : '賣' }} {{ fmtAmtK(Math.abs(s.netAmtK)) }}）</span>
              </p>
            </li>
          </ul>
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
import { computed } from 'vue';
import Card from 'primevue/card';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import FlagList from './FlagList.vue';
import { changeTone, fmtAmtK, fmtInt, fmtPct, fmtPrice, fmtRate } from '../lib/format.js';
import { branchDayCards, netLabel, overlapStocks, signalIndex } from '../lib/branches.js';
import { buildStockViewUrl } from '../../config.js';

const props = defineProps({ rows: Array, stats: Array, signals: Array, empty: Boolean });
defineEmits(['jump']);

const TOP = 10;
/** 個股分點整理：至少幾家觀察分點同時列在大買／大賣名單（2026-12-25 克拉克指定 3 家） */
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
const overlaps = computed(() => overlapStocks(cards.value, MIN_OVERLAP));
const TONE = { up: 'text-surge', down: 'text-ebb', flat: 'text-mute' };
const tone = (v) => TONE[changeTone(v)];
</script>
