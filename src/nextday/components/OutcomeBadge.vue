<template>
  <span v-if="badge" class="inline-block rounded-sm border px-1.5 py-px text-xs" :class="TONE[badge.tone]">{{ badge.text }}</span>
</template>

<script setup>
import { computed } from 'vue';
import { outcomeBadge } from '../lib/outcome.js';

const props = defineProps({ outcome: Object });
const badge = computed(() => outcomeBadge(props.outcome));
// 台股慣例：賺紅、賠綠；停損用綠框加粗；沒進場灰色
const TONE = {
  win: 'border-surge/60 bg-surge/10 text-surge',
  loss: 'border-ebb/60 bg-ebb/10 text-ebb',
  stop: 'border-ebb bg-ebb/20 font-bold text-ebb',
  skip: 'border-hairline text-mute',
};
</script>
