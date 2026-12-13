<template>
  <section>
    <h4 class="mb-1 flex items-baseline gap-2 text-sm">
      {{ title }} <span class="font-mono font-bold">{{ fmtScore(total) }}</span>
      <span v-if="missingCount" class="text-xs text-gold">缺 {{ missingCount }} 項，依有資料的滿分換算</span>
    </h4>
    <div class="overflow-x-auto">
      <table class="w-full min-w-[22rem] text-sm">
        <thead class="text-left text-xs text-mute">
          <tr>
            <th class="py-1 pr-2 font-normal">因子</th>
            <th class="py-1 pr-2 text-right font-normal">數值</th>
            <th class="py-1 text-right font-normal">得分／滿分</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="f in factors ?? []"
            :key="f.key"
            class="border-t border-hairline"
            :class="f.missing ? 'bg-gold/10 text-gold' : ''"
          >
            <td class="py-1 pr-2">
              {{ f.label }}
              <span v-if="f.note" class="block text-xs text-mute">註：{{ f.note }}</span>
            </td>
            <td class="py-1 pr-2 text-right align-top font-mono">{{ f.missing ? '缺' : f.display ?? MISSING }}</td>
            <td class="py-1 text-right align-top font-mono">{{ fmtFactorScore(f) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import { MISSING, fmtFactorScore, fmtScore } from '../lib/format.js';

const props = defineProps({ title: String, total: Number, factors: Array });
const missingCount = computed(() => (props.factors ?? []).filter((f) => f.missing).length);
</script>
