<template>
  <Card v-if="items?.length" :pt="{ body: { class: 'p-4 sm:p-5 gap-0' } }">
    <template #content>
      <h3 class="font-bold">最近的結果</h3>
      <p class="text-xs text-mute">每一筆訊號隔天實際怎麼走。<span class="sm:hidden">表格可以左右滑動 →</span></p>
      <SimpleTable :columns="COLUMNS" :rows="shown" :row-key="rowKey" min-width="34rem" label="最近的結果" class="mt-2 text-sm">
        <template #stock="{ row: o }">
          <a
            :href="buildStockViewUrl(o.code, { date: o.date, side: o.side })"
            target="_blank"
            rel="noopener noreferrer"
            class="text-(--nd-accent) underline-offset-2 hover:underline"
            :title="`在 stock_view 看 ${o.code} ${o.name ?? ''} 的圖表`"
            ><span class="font-mono">{{ o.code }}</span> {{ o.name }} <i class="pi pi-chart-line text-xs" aria-hidden="true"></i
          ></a>
        </template>
        <template #strategy="{ row: o }">
          <span class="text-xs text-mute">{{ groupKeyLabel('strategy', o.strategy) }} · 風險{{ riskLabel(o.riskLevel) }}</span>
          <span v-if="o.historical" class="block text-xs text-crest">歷史重建</span>
        </template>
        <template #outcome="{ row: o }"><OutcomeBadge :outcome="o" /></template>
      </SimpleTable>
      <Button
        v-if="sorted.length > LIMIT"
        link
        size="small"
        class="mt-2 px-0"
        :label="all ? '只看最近 ' + LIMIT + ' 筆' : `顯示全部 ${sorted.length} 筆`"
        @click="all = !all"
      />
    </template>
  </Card>
</template>

<script setup>
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import Card from 'primevue/card';
import SimpleTable from './SimpleTable.vue';
import OutcomeBadge from './OutcomeBadge.vue';
import { riskLabel } from '../lib/format.js';
import { groupKeyLabel } from '../lib/outcome.js';
// 連到 stock_view（另一個專案的K線圖）；與首頁觀察榜共用同一個網址設定
import { buildStockViewUrl } from '../../config.js';

const props = defineProps({ items: Array });
const LIMIT = 10;
const COLUMNS = [
  { key: 'date', header: '訊號日', bodyClass: 'font-mono text-xs text-mute whitespace-nowrap' },
  { key: 'stock', header: '股票', bodyClass: 'whitespace-nowrap' },
  { key: 'strategy', header: '策略', bodyClass: 'whitespace-nowrap' },
  { key: 'outcome', header: '隔天', align: 'right', bodyClass: 'whitespace-nowrap' },
];
const all = ref(false);
const rowKey = (o) => `${o.date}-${o.code}-${o.strategy}`;
// 新到舊；同日依代號
const sorted = computed(() =>
  [...(props.items ?? [])].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.code).localeCompare(String(b.code))),
);
const shown = computed(() => (all.value ? sorted.value : sorted.value.slice(0, LIMIT)));
</script>
