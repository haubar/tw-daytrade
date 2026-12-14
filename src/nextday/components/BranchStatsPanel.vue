<template>
  <section class="space-y-3">
    <p v-if="empty" class="rounded-md border border-hairline bg-panel p-4 text-mute">還沒有分點統計。</p>
    <template v-else-if="stats">
      <header class="rounded-md border border-hairline bg-panel p-3 sm:p-4">
        <h2 class="font-display text-lg">觀察分點：這些大戶買了之後，隔天通常賣掉多少？</h2>
        <p class="mt-1 text-sm text-mute">
          回吐率越高，代表這個分點越常「今天買、明天賣」，隔天的賣壓越大。資料日期 {{ asOf }}。
        </p>
      </header>
      <GlossaryPanel :terms="['隔日沖', '回吐率', '樣本不足']" />
      <ul class="space-y-2">
        <li
          v-for="b in stats"
          :key="`${b.brokerId}-${b.branchId}`"
          class="rounded-md border border-hairline bg-panel p-3"
          :class="b.enabled ? '' : 'opacity-60'"
        >
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="font-bold">{{ b.name }}</h3>
            <span class="font-mono text-xs text-mute">{{ b.brokerId }}／{{ b.branchId }}</span>
            <span
              class="rounded-sm border px-1.5 py-px text-xs"
              :class="b.enabled ? 'border-ebb/60 text-ebb' : 'border-hairline text-mute'"
              >{{ b.enabled ? '追蹤中' : '已停用' }}</span
            >
            <FlagList :flags="b.flags" />
          </div>
          <p class="mt-1 text-sm">{{ describeBranch(b, aggregate) }}</p>
          <dl class="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-5">
            <div class="col-span-2 sm:col-span-1">
              <dt class="text-xs text-mute">{{ replayRateLabel(aggregate) }}</dt>
              <dd class="inline-flex items-center gap-2 font-mono">
                {{ fmtRate(b.rate) }}
                <span v-if="b.rate != null" class="inline-block h-1.5 w-20 rounded-sm bg-hairline" aria-hidden="true">
                  <span class="block h-full rounded-sm bg-gold" :style="{ width: `${Math.round(Math.min(1, Math.max(0, b.rate)) * 100)}%` }"></span>
                </span>
              </dd>
            </div>
            <div>
              <dt class="text-xs text-mute">中位數</dt>
              <dd class="font-mono">{{ fmtRate(b.median) }}</dd>
            </div>
            <div>
              <dt class="text-xs text-mute">紀錄次數</dt>
              <dd class="font-mono">{{ fmtInt(b.samples) }}</dd>
            </div>
            <div>
              <dt class="text-xs text-mute">查不到（隔天沒有賣出資料）</dt>
              <dd class="font-mono">{{ fmtInt(b.missing) }}</dd>
            </div>
            <div>
              <dt class="text-xs text-mute">補回（從富邦歷史頁補）</dt>
              <dd class="font-mono">{{ fmtInt(b.supplemented) }}</dd>
            </div>
          </dl>
        </li>
      </ul>
    </template>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import FlagList from './FlagList.vue';
import GlossaryPanel from './GlossaryPanel.vue';
import { fmtInt, fmtRate } from '../lib/format.js';
import { describeBranch, replayRateLabel } from '../lib/outcome.js';

// aggregate：設定檔 pressure.replay.aggregate（'mean' 或 'median'），沒有時當成 mean
const props = defineProps({ stats: Array, empty: Boolean, aggregate: { type: String, default: 'mean' } });
const asOf = computed(() => props.stats?.[0]?.asOf ?? '—');
</script>
