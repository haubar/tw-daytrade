<template>
  <section class="space-y-4">
    <Message v-if="empty" severity="secondary">這天沒有觀察分點的進出資料。</Message>
    <p v-else-if="!cards.length" class="text-sm text-mute">讀取中…</p>
    <template v-else>
      <p class="text-sm text-mute">
        每個觀察分點這天買最多、賣最多的股票（各前 {{ TOP }} 名，依金額排；只有張數的用收盤價換算，標「約」）。
        有標「S1 做多／S2 放空／其他」的，代表也在這天的清單裡，點一下可以跳到那張卡片。
      </p>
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
import { changeTone, fmtInt, fmtPct, fmtPrice, fmtRate } from '../lib/format.js';
import { branchDayCards, netLabel, signalIndex } from '../lib/branches.js';
import { buildStockViewUrl } from '../../config.js';

const props = defineProps({ rows: Array, stats: Array, signals: Array, empty: Boolean });
defineEmits(['jump']);

const TOP = 10;
// 台股慣例：買（紅）、賣（綠）
const COLUMNS = [
  { key: 'buys', label: '大買', tone: 'text-surge' },
  { key: 'sells', label: '大賣', tone: 'text-ebb' },
];
// 策略 Tag 用中性色，避免和買紅賣綠混在一起
const TAB_SEVERITY = { S1: 'info', S2: 'warn', OTHER: 'secondary' };
const cards = computed(() => branchDayCards(props.rows, props.stats, TOP));
const index = computed(() => signalIndex(props.signals));
const TONE = { up: 'text-surge', down: 'text-ebb', flat: 'text-mute' };
const tone = (v) => TONE[changeTone(v)];
</script>
