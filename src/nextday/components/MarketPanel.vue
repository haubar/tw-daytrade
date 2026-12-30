<template>
  <Card role="region" aria-label="大盤" :pt="{ body: { class: 'p-4 sm:p-5 gap-0' } }">
    <template #content>
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Tag :value="marketStateLabel(market?.state)" :icon="stateTag.icon" class="gap-1.5 text-sm font-bold" :class="stateTag.class" />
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

    <div v-if="sectors?.length" class="mt-4">
      <h2 class="text-xs text-mute">類股強弱（產業平均漲跌）· {{ showAllSectors ? '全部類股' : '只列有候選股的類股' }}</h2>
      <p v-if="!shownSectors.length" class="mt-1.5 text-sm text-mute">今天沒有候選股所在的類股。</p>
      <ul class="mt-1.5 flex flex-wrap gap-2">
        <li
          v-for="s in shownSectors"
          :key="s.industry"
          class="rounded-md border px-2.5 py-1 text-sm"
          :class="s.count > 0 ? 'border-(--p-primary-color)/60 bg-panel-raised' : 'border-hairline text-mute'"
          :title="s.stocks != null ? `該產業 ${s.stocks} 檔，候選 ${s.count} 檔` : `候選 ${s.count} 檔`"
        >
          {{ s.industry }}
          <span class="font-mono" :class="toneClass(s.avgChangePct)">{{ fmtPct(s.avgChangePct, { digits: 1 }) }}</span>
          <span v-if="s.count > 0" class="font-mono text-xs text-(--nd-accent)">候選 {{ s.count }}</span>
        </li>
      </ul>
      <Button
        v-if="hiddenCount > 0 || showAllSectors"
        link
        size="small"
        class="mt-1 px-0"
        :aria-expanded="showAllSectors"
        :label="showAllSectors ? '只看有候選股的類股' : `顯示全部類股（另有 ${hiddenCount} 個）`"
        @click="showAllSectors = !showAllSectors"
      />
    </div>

    <p v-if="dataQuality?.missingSources?.length" class="mt-2 text-xs text-gold">
      計分當時缺少資料來源：{{ dataQuality.missingSources.map(sourceLabel).join('、') }}
    </p>
    <details v-if="notes.length" class="mt-2 text-xs text-mute">
      <summary class="cursor-pointer">資料備註（{{ notes.length }}）：部分數字沒抓到，相關因子會標「缺」</summary>
      <p v-for="n in notes" :key="n" class="mt-1">{{ n }}</p>
    </details>
    </template>
  </Card>
</template>

<script setup>
import { sourceLabel } from '../lib/sources.js';
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import Card from 'primevue/card';
import Tag from 'primevue/tag';
import FlagList from './FlagList.vue';
import { summarizeNotes } from '../lib/outcome.js';
import { MARKET_STATE, changeTone, fmtInt, fmtPct, fmtPrice, marketStateLabel } from '../lib/format.js';

const props = defineProps({ market: Object, sectors: Array, dataQuality: Object });

const TONE = { up: 'text-surge', down: 'text-ebb', flat: 'text-mute' };
const toneClass = (v) => TONE[changeTone(v)];

// 台股慣例：偏多紅（↗）、偏空綠（↘）、中性灰（↔）
const STATE_TAG = {
  up: { icon: 'pi pi-arrow-up-right', class: 'bg-surge/15 text-surge' },
  down: { icon: 'pi pi-arrow-down-right', class: 'bg-ebb/15 text-ebb' },
  flat: { icon: 'pi pi-arrows-h', class: 'bg-panel-raised text-mute' },
};
const stateTag = computed(() => STATE_TAG[MARKET_STATE[props.market?.state]?.tone] ?? STATE_TAG.flat);

const notes = computed(() => summarizeNotes(props.dataQuality?.notes));

const sortedSectors = computed(() =>
  [...(props.sectors ?? [])].sort((a, b) => (b.avgChangePct ?? -Infinity) - (a.avgChangePct ?? -Infinity)),
);
// 預設只列有候選股的類股，其他收在「顯示全部類股」
const showAllSectors = ref(false);
const shownSectors = computed(() => (showAllSectors.value ? sortedSectors.value : sortedSectors.value.filter((s) => s.count > 0)));
const hiddenCount = computed(() => sortedSectors.value.length - sortedSectors.value.filter((s) => s.count > 0).length);
</script>
