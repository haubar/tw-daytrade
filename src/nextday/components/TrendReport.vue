<template>
  <section class="space-y-5">
    <p class="text-sm text-mute">
      趨勢參考標籤是另一套<b>{{ TREND_DISCLAIMER }}</b>的觀察：股票被標上之後，再過 5／10／20 個交易日漲跌多少。
      報酬是<b>收盤對收盤、未扣成本、只看報酬不算勝率</b>。括號裡的 n 是已經到期、算得出報酬的筆數。
    </p>
    <GlossaryPanel :terms="TREND_TERMS" />
    <p v-if="!rows.length" class="text-sm text-mute">還沒有趨勢參考標籤的紀錄。</p>
    <Card v-else :pt="{ body: { class: 'p-4 sm:p-5 gap-0' } }">
      <template #content>
        <p class="mb-2 text-xs text-mute sm:hidden">表格可以左右滑動 →</p>
        <SimpleTable :columns="columns" :rows="rows" :row-key="(r) => r.key" min-width="36rem" label="趨勢參考" class="text-sm">
          <template #tag="{ row: r }">
            <span :class="r.direction === 'weakening' ? 'text-mute' : 'text-crest'">{{ trendRowTitle(r) }}</span>
          </template>
          <template #count="{ row: r }">{{ fmtInt(r.count) }}</template>
          <template v-for="h in horizons" :key="h" #[`r${h}`]="{ row: r }">
            <span v-if="cell(r, h).pending" class="text-mute">{{ cell(r, h).text }}</span>
            <template v-else>
              <span class="block font-mono">
                平均 <span :class="tone(r[`r${h}`].avg)">{{ cell(r, h).avg }}</span>
              </span>
              <span class="block font-mono text-xs text-mute">
                中位數 <span :class="tone(r[`r${h}`].median)">{{ cell(r, h).median }}</span>（n={{ cell(r, h).n }}）
              </span>
            </template>
          </template>
        </SimpleTable>
      </template>
    </Card>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import Card from 'primevue/card';
import SimpleTable from './SimpleTable.vue';
import GlossaryPanel from './GlossaryPanel.vue';
import { changeTone, fmtInt } from '../lib/format.js';
import { TREND_DISCLAIMER, TREND_TERMS, fmtTrendCell, trendHorizons, trendRowTitle, trendRows } from '../lib/trend.js';

const props = defineProps({ report: Object });
const rows = computed(() => trendRows(props.report));
// 天期取所有列的聯集（通常是 5／10／20）
const horizons = computed(() => [...new Set(rows.value.flatMap((r) => trendHorizons(r)))].sort((a, b) => a - b));
const cell = (r, h) => fmtTrendCell(r[`r${h}`]);
const TONE = { up: 'text-surge', down: 'text-ebb', flat: 'text-mute' };
const tone = (v) => TONE[changeTone(v)];
const columns = computed(() => [
  { key: 'tag', header: '標籤', frozen: true, bodyClass: 'whitespace-nowrap' },
  { key: 'count', header: '筆數', align: 'right', headerClass: 'whitespace-nowrap', bodyClass: 'font-mono' },
  ...horizons.value.map((h) => ({ key: `r${h}`, header: `${h} 日後`, align: 'right', headerClass: 'whitespace-nowrap', bodyClass: 'whitespace-nowrap' })),
]);
</script>
