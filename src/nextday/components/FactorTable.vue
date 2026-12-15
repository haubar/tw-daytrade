<template>
  <section>
    <h4 class="mb-1 flex flex-wrap items-baseline gap-x-2 text-base font-bold">
      {{ title }} <span class="font-mono">{{ fmtScore(total) }}</span>
      <span v-if="missingCount" class="text-xs font-normal text-gold">缺 {{ missingCount }} 項，依有資料的滿分換算</span>
    </h4>
    <!-- 給小白的白話說明＋主因摘要 -->
    <p v-if="meaning" class="text-xs text-mute">{{ meaning }}</p>
    <p class="mb-2 mt-1 text-sm">
      <template v-if="keys.length">
        <i class="pi pi-star-fill mr-1 text-xs" :class="tone.text" aria-hidden="true" />主因：<strong :class="tone.text">{{ keys.join('、') }}</strong>
      </template>
      <span v-else class="text-mute">沒有特別突出的項目（每一項都不到滿分的一半）。</span>
    </p>
    <!-- 電腦：三欄；手機：數值欄收起，改寫在因子名稱下方，不必左右滑 -->
    <SimpleTable :columns="COLUMNS" :rows="factors ?? []" :row-key="(f) => f.key" :row-class="rowClass" :label="title" class="text-sm">
      <template #label="{ row: f }">
        <span v-if="factorEmphasis(f) === 'key'" class="mr-1.5 rounded-sm px-1 text-xs font-bold" :class="tone.chip">主因</span>{{ f.label }}
        <span v-if="f.note" class="block text-xs font-normal text-mute">註：{{ f.note }}</span>
        <span class="block font-mono text-xs font-normal text-mute sm:hidden">數值 {{ valueText(f) }}</span>
      </template>
      <template #value="{ row: f }">{{ valueText(f) }}</template>
      <template #score="{ row: f }">{{ fmtFactorScore(f) }}</template>
    </SimpleTable>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import SimpleTable from './SimpleTable.vue';
import { MISSING, factorEmphasis, fmtFactorScore, fmtScore, keyFactors } from '../lib/format.js';

const props = defineProps({ title: String, total: Number, factors: Array, kind: String });
const COLUMNS = [
  { key: 'label', header: '因子' },
  { key: 'value', header: '數值', align: 'right', headerClass: 'hidden sm:table-cell', bodyClass: 'hidden font-mono sm:table-cell' },
  { key: 'score', header: '得分／滿分', align: 'right', headerClass: 'whitespace-nowrap', bodyClass: 'font-mono whitespace-nowrap' },
];
// 分數高是好事（承接力）用藍色；分數高是壞事（倒貨壓力、當沖風險）用紅色
const KIND = {
  support: { meaning: '分數越高，代表明天越有人願意承接買盤，對做多越有利。', good: true },
  pressure: { meaning: '分數越高，代表今天大買的分點明天越可能倒貨（開高走低）。', good: false },
  risk: { meaning: '分數越高，代表這檔當沖越危險（波動大、容易被套）。', good: false },
};
const meaning = computed(() => KIND[props.kind]?.meaning ?? null);
const tone = computed(() =>
  KIND[props.kind]?.good
    ? { text: 'text-(--nd-accent)', chip: 'bg-(--nd-accent)/15 text-(--nd-accent)', row: 'bg-(--nd-accent)/5 font-bold' }
    : { text: 'text-surge', chip: 'bg-surge/15 text-surge', row: 'bg-surge/5 font-bold' },
);
const keys = computed(() => keyFactors(props.factors));
const missingCount = computed(() => (props.factors ?? []).filter((f) => f.missing).length);
const valueText = (f) => (f.missing ? '缺' : f.display ?? MISSING);
const rowClass = (f) => {
  if (f.missing) return 'bg-gold/10 text-gold';
  const e = factorEmphasis(f);
  if (e === 'key') return tone.value.row;
  return e === 'zero' ? 'text-mute opacity-70' : '';
};
</script>
