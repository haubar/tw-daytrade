<template>
  <article
    class="rounded-md border bg-panel"
    :class="high ? 'border-surge bg-surge/5' : 'border-hairline'"
  >
    <button
      type="button"
      class="block w-full p-3 text-left"
      :aria-expanded="open"
      @click="open = !open"
    >
      <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span class="text-mute">{{ open ? '▾' : '▸' }}</span>
        <span class="font-mono font-bold">{{ signal.code }}</span>
        <span class="font-bold">{{ signal.name }}</span>
        <span class="text-xs text-mute">{{ signal.industry || '未分類' }} · {{ signal.market === 'TPEx' ? '上櫃' : '上市' }}</span>
        <span
          v-for="h in signal.hotSectors ?? []"
          :key="h"
          class="rounded-sm bg-panel-raised px-1.5 text-xs text-crest"
          >{{ h }}</span
        >
        <span class="ml-auto font-mono" :class="toneClass(signal.changePct)">
          {{ fmtPrice(signal.close) }} {{ fmtPct(signal.changePct) }}
        </span>
      </div>

      <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-sm">
        <span>承接 <b>{{ fmtScore(signal.support) }}</b></span>
        <span>壓力 <b>{{ fmtScore(signal.pressure) }}</b></span>
        <span :class="riskClass">
          風險 <b>{{ fmtScore(signal.risk) }}</b> [{{ riskLabel(signal.riskLevel) }}]
        </span>
        <span class="text-xs text-mute">量 {{ fmtInt(signal.volumeLots) }} 張</span>
        <span class="font-body text-sm" :class="positionClass">→ {{ positionLabel(signal.position) }}</span>
        <span class="font-body text-xs text-mute">{{ signal.label }}</span>
      </div>

      <div v-if="outcome" class="mt-1.5"><OutcomeBadge :outcome="outcome" /></div>
      <div v-if="signal.trendTags?.length" class="mt-1.5"><TrendTags :trend-tags="signal.trendTags" /></div>

      <div v-if="topRisks.length || signal.flags?.length" class="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
        <span v-if="topRisks.length" class="text-mute">主要風險：{{ topRisks.join('、') }}</span>
        <FlagList :flags="signal.flags" />
        <span v-if="signal.backfilled" class="rounded-sm border border-gold/60 px-1.5 py-px text-gold">補算</span>
      </div>
    </button>

    <div class="flex justify-end px-3 pb-2" :class="open ? '' : '-mt-1'">
      <a
        :href="signal.fubonUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="text-sm text-gold underline"
        @click.stop
        >富邦個股頁 ↗</a
      >
    </div>

    <div v-if="open" class="space-y-4 border-t border-hairline p-3">
      <div v-if="high" class="rounded-sm border border-surge px-3 py-2 text-sm text-surge">
        風險高：不建議操作，僅列出供記錄。
      </div>

      <OutcomeDetail v-if="outcome" :outcome="outcome" :trade-date="tradeDate" />

      <dl v-if="signal.entry" class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt class="text-mute">方向</dt>
        <dd>{{ signal.entry.side === 'short' ? '放空（先賣後買）' : '做多' }}</dd>
        <dt class="text-mute">開盤漲幅</dt>
        <dd class="font-mono">{{ fmtRange(signal.entry.openRangePct) }}</dd>
        <template v-if="signal.entry.skipIfOpenAbovePct != null">
          <dt class="text-mute">不做</dt>
          <dd>開盤漲幅超過 <span class="font-mono">{{ signal.entry.skipIfOpenAbovePct }}%</span></dd>
        </template>
        <template v-if="signal.entry.limitUpPrice != null">
          <dt class="text-mute">T+1 漲停價</dt>
          <dd class="font-mono">{{ fmtPrice(signal.entry.limitUpPrice) }}</dd>
        </template>
        <dt class="text-mute">觸發</dt>
        <dd>{{ signal.entry.trigger }}</dd>
        <dt class="text-mute">停損</dt>
        <dd>{{ signal.entry.stopLoss }}</dd>
        <dt class="text-mute">出場</dt>
        <dd>{{ signal.entry.exit }}</dd>
      </dl>
      <p v-else class="text-sm text-mute">沒有進場規則（{{ signal.label }}）。</p>

      <FactorTable title="倒貨壓力" :total="signal.pressure" :factors="signal.factors?.pressure" />
      <FactorTable title="承接力" :total="signal.support" :factors="signal.factors?.support" />
      <FactorTable title="當沖風險" :total="signal.risk" :factors="signal.factors?.risk" />
      <BranchTable :branches="signal.branches" />
      <TrendTags :trend-tags="signal.trendTags" detail />
    </div>
  </article>
</template>

<script setup>
import { computed, ref } from 'vue';
import FlagList from './FlagList.vue';
import FactorTable from './FactorTable.vue';
import BranchTable from './BranchTable.vue';
import OutcomeBadge from './OutcomeBadge.vue';
import OutcomeDetail from './OutcomeDetail.vue';
import TrendTags from './TrendTags.vue';
import {
  changeTone, fmtInt, fmtPct, fmtPrice, fmtRange, fmtScore, positionLabel, riskLabel, topRiskFactors,
} from '../lib/format.js';
import { isHighRisk } from '../lib/sort.js';

const props = defineProps({ signal: { type: Object, required: true }, outcome: Object, tradeDate: String });
const open = ref(false);

const TONE = { up: 'text-surge', down: 'text-ebb', flat: 'text-mute' };
const toneClass = (v) => TONE[changeTone(v)];

const high = computed(() => isHighRisk(props.signal));
const riskClass = computed(() =>
  props.signal.riskLevel === 'high' ? 'text-surge' : props.signal.riskLevel === 'medium' ? 'text-gold' : 'text-paper',
);
const positionClass = computed(() =>
  props.signal.position === 'none' ? 'text-surge' : props.signal.position === 'half' ? 'text-gold' : 'text-paper',
);
const topRisks = computed(() => topRiskFactors(props.signal.factors?.risk));
</script>
