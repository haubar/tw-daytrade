<template>
  <Tag v-if="badge" :value="badge.text" :icon="ICON[badge.tone]" class="gap-1 px-2 py-0.5 text-xs" :class="TONE[badge.tone]" />
</template>

<script setup>
import { computed } from 'vue';
import Tag from 'primevue/tag';
import { outcomeBadge } from '../lib/outcome.js';

const props = defineProps({ outcome: Object });
const badge = computed(() => outcomeBadge(props.outcome));
// 台股慣例：賺紅、賠綠；停損用綠框加粗；沒進場灰色（漲跌色是語意色，蓋過 Tag 預設色）
// 圖示：賺 ✓、停損／賠 ✕、沒進場 －
const ICON = { win: 'pi pi-check-circle', loss: 'pi pi-times-circle', stop: 'pi pi-times-circle', skip: 'pi pi-minus-circle' };
const TONE = {
  win: 'border border-surge/60 bg-surge/15 text-surge',
  loss: 'border border-ebb/60 bg-ebb/15 text-ebb',
  stop: 'border border-ebb bg-ebb/25 font-bold text-ebb',
  skip: 'border border-hairline bg-transparent font-normal text-mute',
};
</script>
