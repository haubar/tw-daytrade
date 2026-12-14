<template>
  <section>
    <h4 class="mb-2 text-base font-bold">觀察分點</h4>
    <p v-if="branches?.length" class="mb-1 text-xs text-mute sm:hidden">表格可以左右滑動 →</p>
    <p v-if="!branches?.length" class="text-sm text-mute">沒有觀察分點資料。</p>
    <div v-else class="overflow-x-auto">
      <table class="w-full min-w-[28rem] text-sm">
        <thead class="text-left text-xs text-mute">
          <tr>
            <th class="py-1.5 pr-2 font-normal">分點</th>
            <th class="py-1.5 pr-2 text-right font-normal">淨買（張）</th>
            <th class="py-1.5 pr-2 text-right font-normal">淨買金額</th>
            <th class="py-1.5 pr-2 text-right font-normal">回吐率</th>
            <th class="py-1.5 pr-2 text-right font-normal">樣本</th>
            <th class="py-1.5 font-normal"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="b in branches" :key="b.branchName" class="border-t border-hairline">
            <td class="py-2.5 pr-2">{{ b.branchName }}</td>
            <td class="py-2.5 pr-2 text-right font-mono">{{ fmtInt(b.netLots, { sign: true }) }}</td>
            <td class="py-2.5 pr-2 text-right font-mono">{{ fmtAmtK(b.netAmtK, { sign: true }) }}</td>
            <td class="py-2.5 pr-2 text-right font-mono" :class="b.replayRate == null ? 'text-gold' : ''">
              {{ b.replayRate == null ? '缺' : fmtRate(b.replayRate) }}
            </td>
            <td class="py-2.5 pr-2 text-right font-mono">{{ fmtInt(b.replaySamples) }}</td>
            <td class="py-2.5"><FlagList :flags="b.flags" /></td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<script setup>
import FlagList from './FlagList.vue';
import { fmtAmtK, fmtInt, fmtRate } from '../lib/format.js';

defineProps({ branches: Array });
</script>
