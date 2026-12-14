<template>
  <section class="rounded-md border border-hairline bg-panel p-4 text-sm">
    <h2 class="font-display text-lg">參數（唯讀）</h2>
    <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
      <dt class="text-mute">這天訊號使用的參數版本</dt>
      <dd class="font-mono">{{ day?.configVersion ?? '—' }}</dd>
      <dt class="text-mute">目前設定檔版本</dt>
      <dd class="font-mono">
        {{ config?.version ?? '—' }}
        <span v-if="configSample" class="text-gold">（範例資料）</span>
        <span v-else-if="config?.version && day?.configVersion && config.version !== day.configVersion" class="text-gold">
          （與這天訊號不同）
        </span>
      </dd>
      <template v-if="labels">
        <dt class="text-mute">做多要求的承接力</dt>
        <dd class="font-mono">{{ labels.supportHigh ?? '—' }} 分以上</dd>
        <dt class="text-mute">放空要求的倒貨壓力</dt>
        <dd>
          <span class="font-mono">{{ labels.s2PressureMin ?? labels.pressureHigh ?? '—' }}</span> 分以上
          <span v-if="trial" class="text-gold">
            （試行中：{{ labels.s2PressureMin }}–{{ labels.pressureHigh - 1 }} 分會標「試行門檻」，樣本還少，請保守看待）
          </span>
        </dd>
        <dt class="text-mute">「壓力高」的分界</dt>
        <dd class="font-mono">{{ labels.pressureHigh ?? '—' }} 分</dd>
      </template>
    </dl>
    <section v-if="trendRules.length" class="mt-4">
      <h3 class="font-display">趨勢參考標籤的條件 <span class="text-xs text-mute">（只供參考，不是當沖訊號）</span></h3>
      <p class="mt-1 text-xs text-mute">
        讀最近 {{ trend.historyDays }} 個交易日；轉弱看過去 {{ trend.lookbackDays }} 日內標過的；之後追蹤
        {{ (trend.horizons ?? []).join('／') }} 日報酬。
      </p>
      <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <template v-for="r in trendRules" :key="r.name">
          <dt class="text-mute">{{ r.name }}</dt>
          <dd>{{ r.text }}</dd>
        </template>
      </dl>
    </section>
    <p class="mt-3 text-mute">所有門檻與權重都是起始假設，尚未回測。第一版只能檢視，修改請改 config/nextday.json。</p>
    <details v-if="config && !configSample" class="mt-3">
      <summary class="cursor-pointer text-gold">完整設定</summary>
      <pre class="mt-2 overflow-x-auto rounded-sm bg-ink p-2 font-mono text-xs">{{ JSON.stringify(config, null, 2) }}</pre>
    </details>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import { trendRuleLines } from '../lib/trend.js';

const props = defineProps({ config: Object, configSample: Boolean, day: Object });
const labels = computed(() => props.config?.labels ?? null);
const trend = computed(() => props.config?.trend ?? null);
const trendRules = computed(() => trendRuleLines(trend.value));
const trial = computed(() => {
  const l = labels.value;
  return Number.isFinite(l?.s2PressureMin) && Number.isFinite(l?.pressureHigh) && l.s2PressureMin < l.pressureHigh;
});
</script>
