<template>
  <div>
    <p v-if="!signals?.length" class="rounded-md border border-hairline bg-panel p-4 text-sm text-mute">這個分頁今天沒有股票。</p>
    <template v-else-if="grouped">
      <section v-for="g in groups" :key="g.industry" class="mb-6">
        <h3 class="mb-2 text-sm text-mute">
          {{ g.industry }} <span class="font-mono text-xs">({{ g.signals.length }})</span>
        </h3>
        <ul class="space-y-4">
          <li v-for="s in g.signals" :key="s.code"><SignalCard :signal="s" :outcome="outcomes?.get(s.code)" :trade-date="tradeDate" :signal-date="signalDate" /></li>
        </ul>
      </section>
    </template>
    <ul v-else class="space-y-4">
      <li v-for="s in signals" :key="s.code"><SignalCard :signal="s" :outcome="outcomes?.get(s.code)" :trade-date="tradeDate" :signal-date="signalDate" /></li>
    </ul>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import SignalCard from './SignalCard.vue';
import { groupByIndustry } from '../lib/group.js';

const props = defineProps({ signals: Array, grouped: Boolean, outcomes: Map, tradeDate: String, signalDate: String });
const groups = computed(() => groupByIndustry(props.signals));
</script>
