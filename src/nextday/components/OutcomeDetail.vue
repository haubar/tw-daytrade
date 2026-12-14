<template>
  <section class="rounded-md border border-hairline bg-panel-raised p-3 text-sm leading-relaxed sm:p-4">
    <h4 class="flex flex-wrap items-center gap-2">
      隔天（{{ tradeDate }}）實際結果 <OutcomeBadge :outcome="outcome" />
    </h4>
    <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
      <dt class="text-mute">開盤</dt>
      <dd class="font-mono">
        {{ fmtPrice(outcome.open) }}
        <span :class="tone(outcome.gapPct)">（比前一天收盤 {{ fmtPct(outcome.gapPct) }}）</span>
      </dd>
      <dt class="text-mute">盤中</dt>
      <dd class="font-mono">
        最高 {{ fmtPrice(outcome.high) }}（{{ fmtPct(outcome.toHighPct) }}）、最低 {{ fmtPrice(outcome.low) }}（{{ fmtPct(outcome.toLowPct) }}）、收盤
        {{ fmtPrice(outcome.close) }}（{{ fmtPct(outcome.o2cPct) }}）<span class="font-body text-xs text-mute">　括號內都是和開盤價比</span>
      </dd>
      <template v-if="outcome.entered">
        <dt class="text-mute">出場</dt>
        <dd>
          <span class="font-mono">{{ fmtPrice(outcome.exitPrice) }}</span>
          {{ outcome.stopped ? '（碰到停損價，認賠出場）' : '（收盤前出場）' }}
        </dd>
        <dt class="text-mute">扣成本後</dt>
        <dd>
          <span class="font-mono" :class="tone(outcome.netPct)">{{ fmtPct(outcome.netPct) }}</span>
          <span class="text-mute">，以 10 萬元換算約 </span>
          <span class="font-mono" :class="tone(outcome.netPct)">{{ fmtYuan(perCapital(outcome.netPct)) }}</span>
        </dd>
      </template>
    </dl>
    <p v-if="outcome.flags?.includes('近似')" class="mt-2 text-xs text-gold">
      近似值：沒有每分鐘價格，假設用開盤價進場；當天只要碰到停損價就算停損。
    </p>
  </section>
</template>

<script setup>
import OutcomeBadge from './OutcomeBadge.vue';
import { changeTone, fmtPct, fmtPrice } from '../lib/format.js';
import { fmtYuan, perCapital } from '../lib/outcome.js';

defineProps({ outcome: { type: Object, required: true }, tradeDate: String });
const TONE = { up: 'text-surge', down: 'text-ebb', flat: 'text-mute' };
const tone = (v) => TONE[changeTone(v)];
</script>
