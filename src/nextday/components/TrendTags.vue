<template>
  <!-- 摘要：卡片上的小標籤（顏色比 S1／S2 淡）；detail：展開後的原因與附註 -->
  <span v-if="!detail && tags.length" class="inline-flex flex-wrap items-center gap-1">
    <Tag
      v-for="t in tags"
      :key="t.id + t.direction"
      v-tooltip.top="trendTagTitle(t)"
      :value="trendTagLabel(t)"
      :severity="t.direction === 'weakening' ? 'secondary' : 'info'"
      rounded
      class="border border-dashed bg-transparent text-xs font-normal"
      :class="t.direction === 'weakening' ? 'border-mute/60' : 'border-crest/50 text-crest'"
    />
    <span class="text-xs text-mute">（趨勢{{ TREND_DISCLAIMER }}）</span>
  </span>

  <section v-else-if="detail && tags.length" class="rounded-md border border-dashed border-hairline p-3 text-sm sm:p-4">
    <h4 class="text-base font-bold">趨勢參考 <span class="text-xs font-normal text-mute">— {{ TREND_DISCLAIMER }}，跟上面的進出場建議無關</span></h4>
    <ul class="mt-2 space-y-3">
      <li v-for="t in tags" :key="t.id + t.direction">
        <p :class="t.direction === 'weakening' ? 'text-mute' : 'text-crest'">
          {{ trendTagLabel(t) }}
          <span v-if="t.horizon" class="text-xs text-mute">· 參考期間 {{ t.horizon }}</span>
        </p>
        <p v-if="termText(t)" class="text-xs text-mute">{{ t.name }}是指：{{ termText(t) }}</p>
        <ul class="ml-4 mt-0.5 list-disc text-xs text-mute">
          <li v-for="r in t.reasons ?? []" :key="r">{{ r }}</li>
        </ul>
        <p v-if="t.flags?.length" class="mt-0.5 text-xs text-gold">附註：{{ t.flags.join('、') }}</p>
      </li>
    </ul>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import Tag from 'primevue/tag';
import { TREND_DISCLAIMER, sortTrendTags, trendTermText as termText, trendTagLabel, trendTagTitle } from '../lib/trend.js';

const props = defineProps({ trendTags: Array, detail: Boolean });
const tags = computed(() => sortTrendTags(props.trendTags));
</script>
