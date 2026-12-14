<template>
  <section class="space-y-5">
    <p class="text-sm text-mute">
      趨勢參考標籤是另一套<b>{{ TREND_DISCLAIMER }}</b>的觀察：股票被標上之後，再過 5／10／20 個交易日漲跌多少。
      報酬是<b>收盤對收盤、未扣成本、只看報酬不算勝率</b>。括號裡的 n 是已經到期、算得出報酬的筆數。
    </p>
    <GlossaryPanel :terms="TREND_TERMS" />
    <p v-if="!rows.length" class="text-sm text-mute">還沒有趨勢參考標籤的紀錄。</p>
    <ul v-else class="space-y-4">
      <li
        v-for="r in rows"
        :key="r.key"
        class="rounded-lg border border-dashed p-4 sm:p-5"
        :class="r.direction === 'weakening' ? 'border-hairline' : 'border-crest/40'"
      >
        <div class="flex flex-wrap items-baseline gap-2">
          <h3 :class="r.direction === 'weakening' ? 'text-mute' : 'text-crest'">{{ trendRowTitle(r) }}</h3>
          <span class="text-xs text-mute">共 {{ fmtInt(r.count) }} 筆</span>
        </div>
        <dl class="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-3 sm:gap-3">
          <div v-for="h in trendHorizons(r)" :key="h" class="rounded-md border border-hairline bg-ink/40 px-3 py-2">
            <dt class="text-xs text-mute">{{ h }} 日後</dt>
            <dd v-if="cell(r, h).pending" class="text-mute">{{ cell(r, h).text }}</dd>
            <dd v-else class="font-mono text-sm sm:text-base">
              平均 <span :class="tone(r[`r${h}`].avg)">{{ cell(r, h).avg }}</span> · 中位數
              <span :class="tone(r[`r${h}`].median)">{{ cell(r, h).median }}</span>
              <span class="text-xs text-mute">（n={{ cell(r, h).n }}）</span>
            </dd>
          </div>
        </dl>
      </li>
    </ul>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import GlossaryPanel from './GlossaryPanel.vue';
import { changeTone, fmtInt } from '../lib/format.js';
import { TREND_DISCLAIMER, TREND_TERMS, fmtTrendCell, trendHorizons, trendRowTitle, trendRows } from '../lib/trend.js';

const props = defineProps({ report: Object });
const rows = computed(() => trendRows(props.report));
const cell = (r, h) => fmtTrendCell(r[`r${h}`]);
const TONE = { up: 'text-surge', down: 'text-ebb', flat: 'text-mute' };
const tone = (v) => TONE[changeTone(v)];
</script>
