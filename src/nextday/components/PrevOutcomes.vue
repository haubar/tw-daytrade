<template>
  <!-- 上一次預測的結果：選定的訊號日還沒有隔天結果時，列出前一個已有結果的訊號日怎麼走 -->
  <Card v-if="outcomes" :pt="{ body: { class: 'p-4 sm:p-5 gap-0' } }">
    <template #content>
      <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 class="font-bold"><i class="pi pi-history mr-1.5 text-sm" aria-hidden="true" />上一次預測的結果</h2>
        <span class="text-xs text-mute">{{ outcomes.date }} 的清單 → {{ outcomes.tradeDate }} 實際走勢（近似值）</span>
      </div>
      <p class="mt-2 text-sm">{{ summary.text }}</p>

      <ul v-if="summary.rows.length" class="mt-3 divide-y divide-(--p-content-border-color) text-sm">
        <li v-for="o in summary.rows" :key="o.code" class="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
          <span class="min-w-0 whitespace-nowrap">
            <span class="font-mono">{{ o.code }}</span> {{ o.name }}
          </span>
          <span class="text-xs text-mute whitespace-nowrap">
            <i :class="STRATEGY_ICON[o.strategy]" class="text-[0.65rem]" aria-hidden="true" />
            {{ o.strategy === 'S1' ? '做多' : '放空' }} · {{ positionLabel(o.position) }}
          </span>
          <OutcomeBadge class="ml-auto" :outcome="o" />
        </li>
      </ul>
      <p v-if="summary.others" class="mt-2 text-xs text-mute">另有 {{ summary.others }} 檔不建議操作，只記錄走勢。</p>

      <Button
        link
        size="small"
        class="mt-2 px-0"
        icon="pi pi-arrow-right"
        icon-pos="right"
        :label="`看 ${outcomes.date} 完整清單`"
        @click="$emit('open', outcomes.date)"
      />
    </template>
  </Card>
</template>

<script setup>
import { computed } from 'vue';
import Button from 'primevue/button';
import Card from 'primevue/card';
import OutcomeBadge from './OutcomeBadge.vue';
import { STRATEGY_ICON, positionLabel } from '../lib/format.js';
import { summarizeOutcomes } from '../lib/outcome.js';

const props = defineProps({ outcomes: Object });
defineEmits(['open']);
const summary = computed(() => summarizeOutcomes(props.outcomes));
</script>
