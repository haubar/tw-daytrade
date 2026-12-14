<template>
  <section class="space-y-5">
    <Message v-if="empty" severity="secondary">還沒有分點統計。</Message>
    <template v-else-if="stats">
      <Card :pt="{ body: { class: 'p-4 sm:p-5 gap-0' } }">
        <template #content>
        <h2 class="font-display text-lg">觀察分點：這些大戶買了之後，隔天通常賣掉多少？</h2>
        <p class="mt-1 text-sm text-mute">
          回吐率越高，代表這個分點越常「今天買、明天賣」，隔天的賣壓越大。資料日期 {{ asOf }}。
        </p>
        </template>
      </Card>
      <GlossaryPanel :terms="['隔日沖', '回吐率', '樣本不足']" />
      <ul class="space-y-4">
        <li v-for="b in stats" :key="`${b.brokerId}-${b.branchId}`">
          <Card :class="b.enabled ? '' : 'opacity-60'" :pt="{ body: { class: 'p-4 sm:p-5 gap-0' } }">
          <template #content>
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="font-bold">{{ b.name }}</h3>
            <span class="font-mono text-xs text-mute">{{ b.brokerId }}／{{ b.branchId }}</span>
            <Tag :severity="b.enabled ? 'info' : 'secondary'" :value="b.enabled ? '追蹤中' : '已停用'" class="text-xs" />
            <FlagList :flags="b.flags" />
          </div>
          <p class="mt-2 text-sm">{{ describeBranch(b, aggregate) }}</p>
          <dl class="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-5 sm:gap-3">
            <div class="col-span-2 sm:col-span-1 rounded-md border border-hairline bg-ink/40 px-3 py-2">
              <dt class="text-xs text-mute">{{ replayRateLabel(aggregate) }}</dt>
              <dd class="inline-flex items-center gap-2 font-mono text-base sm:text-lg">
                {{ fmtRate(b.rate) }}
                <span v-if="b.rate != null" class="inline-block h-1.5 w-20 rounded-sm bg-hairline" aria-hidden="true">
                  <span class="block h-full rounded-sm bg-(--p-primary-color)" :style="{ width: `${Math.round(Math.min(1, Math.max(0, b.rate)) * 100)}%` }"></span>
                </span>
              </dd>
            </div>
            <div class="rounded-md border border-hairline bg-ink/40 px-3 py-2">
              <dt class="text-xs text-mute">中位數</dt>
              <dd class="font-mono text-base sm:text-lg">{{ fmtRate(b.median) }}</dd>
            </div>
            <div class="rounded-md border border-hairline bg-ink/40 px-3 py-2">
              <dt class="text-xs text-mute">紀錄次數</dt>
              <dd class="font-mono text-base sm:text-lg">{{ fmtInt(b.samples) }}</dd>
            </div>
            <div class="rounded-md border border-hairline bg-ink/40 px-3 py-2">
              <dt class="text-xs text-mute">查不到（隔天沒有賣出資料）</dt>
              <dd class="font-mono text-base sm:text-lg">{{ fmtInt(b.missing) }}</dd>
            </div>
            <div class="rounded-md border border-hairline bg-ink/40 px-3 py-2">
              <dt class="text-xs text-mute">補回（從富邦歷史頁補）</dt>
              <dd class="font-mono text-base sm:text-lg">{{ fmtInt(b.supplemented) }}</dd>
            </div>
          </dl>
          </template>
          </Card>
        </li>
      </ul>
    </template>
  </section>
</template>

<script setup>
import Card from 'primevue/card';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import { computed } from 'vue';
import FlagList from './FlagList.vue';
import GlossaryPanel from './GlossaryPanel.vue';
import { fmtInt, fmtRate } from '../lib/format.js';
import { describeBranch, replayRateLabel } from '../lib/outcome.js';

// aggregate：設定檔 pressure.replay.aggregate（'mean' 或 'median'），沒有時當成 mean
const props = defineProps({ stats: Array, empty: Boolean, aggregate: { type: String, default: 'mean' } });
const asOf = computed(() => props.stats?.[0]?.asOf ?? '—');
</script>
