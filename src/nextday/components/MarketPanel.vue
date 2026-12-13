<template>
  <section class="rounded-md border border-hairline bg-panel p-3 sm:p-4" aria-label="大盤">
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span class="rounded-sm px-2 py-0.5 text-sm font-bold" :class="stateClass">
        {{ marketStateLabel(market?.state) }}
      </span>
      <span class="font-mono">
        加權 {{ fmtPrice(market?.taiexClose) }}
        <span :class="toneClass(market?.taiexChangePct)">{{ fmtPct(market?.taiexChangePct) }}</span>
      </span>
      <span class="font-mono text-sm">
        距 20 日線
        <span :class="toneClass(market?.taiexVsMa20Pct)">{{ fmtPct(market?.taiexVsMa20Pct) }}</span>
      </span>
      <FlagList :flags="market?.flags" />
    </div>
    <p v-if="market?.reasons?.length" class="mt-1 text-xs text-mute">判斷理由：{{ market.reasons.join('；') }}</p>
    <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-sm text-mute">
      <span>上漲 <b class="text-surge">{{ fmtInt(market?.advancers) }}</b> ／ 下跌 <b class="text-ebb">{{ fmtInt(market?.decliners) }}</b>
        （{{ fmtPct(market?.advancerRatio, { digits: 1, sign: false }) }}）</span>
      <span>漲停 {{ fmtInt(market?.limitUp) }} ／ 跌停 {{ fmtInt(market?.limitDown) }}</span>
    </div>

    <div v-if="sectors?.length" class="mt-3">
      <h2 class="text-xs text-mute">類股強弱（產業平均漲跌，有候選股的類股標亮）</h2>
      <ul class="mt-1 flex gap-2 overflow-x-auto pb-1">
        <li
          v-for="s in sortedSectors"
          :key="s.industry"
          class="shrink-0 rounded-sm border px-2 py-1 text-sm"
          :class="s.count > 0 ? 'border-gold/60 bg-panel-raised' : 'border-hairline text-mute'"
          :title="s.stocks != null ? `該產業 ${s.stocks} 檔，候選 ${s.count} 檔` : `候選 ${s.count} 檔`"
        >
          {{ s.industry }}
          <span class="font-mono" :class="toneClass(s.avgChangePct)">{{ fmtPct(s.avgChangePct, { digits: 1 }) }}</span>
          <span v-if="s.count > 0" class="font-mono text-xs text-gold">候選 {{ s.count }}</span>
        </li>
      </ul>
    </div>

    <p v-if="dataQuality?.missingSources?.length" class="mt-2 text-xs text-gold">
      缺少資料來源：{{ dataQuality.missingSources.join('、') }}
    </p>
    <details v-if="notes.length" class="mt-2 text-xs text-mute">
      <summary class="cursor-pointer">資料備註（{{ notes.length }}）：部分數字沒抓到，相關因子會標「缺」</summary>
      <p v-for="n in notes" :key="n" class="mt-1">{{ n }}</p>
    </details>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import FlagList from './FlagList.vue';
import { summarizeNotes } from '../lib/outcome.js';
import { MARKET_STATE, changeTone, fmtInt, fmtPct, fmtPrice, marketStateLabel } from '../lib/format.js';

const props = defineProps({ market: Object, sectors: Array, dataQuality: Object });

const TONE = { up: 'text-surge', down: 'text-ebb', flat: 'text-mute' };
const toneClass = (v) => TONE[changeTone(v)];

const stateClass = computed(() => {
  const tone = MARKET_STATE[props.market?.state]?.tone;
  if (tone === 'up') return 'bg-surge/20 text-surge';
  if (tone === 'down') return 'bg-ebb/20 text-ebb';
  return 'bg-panel-raised text-paper';
});

const notes = computed(() => summarizeNotes(props.dataQuality?.notes));

const sortedSectors = computed(() =>
  [...(props.sectors ?? [])].sort((a, b) => (b.avgChangePct ?? -Infinity) - (a.avgChangePct ?? -Infinity)),
);
</script>
