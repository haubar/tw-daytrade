<template>
  <main class="mx-auto max-w-5xl px-3 py-4 sm:px-5 sm:py-6">
    <header class="flex flex-wrap items-center gap-x-4 gap-y-2">
      <h1 class="font-display text-xl sm:text-2xl">隔日沖觀察清單</h1>
      <span
        v-if="sample"
        class="rounded-sm border border-gold px-2 py-0.5 text-xs text-gold"
        :title="sampleReason"
        >範例資料</span
      >
      <span
        v-if="day?.historical"
        class="rounded-sm border border-crest px-2 py-0.5 text-xs text-crest"
        title="以本機回補資料事後重建的訊號，不是當天盤後即時產生"
        >歷史重建</span
      >
      <div class="ml-auto flex items-center gap-2">
        <label for="nd-date" class="text-sm text-mute">訊號日</label>
        <select
          id="nd-date"
          v-model="date"
          class="rounded-sm border border-hairline bg-panel px-2 py-1 font-mono text-sm"
          :disabled="!dates.length"
        >
          <option v-for="d in dates" :key="d" :value="d">{{ dateOptionLabel(d, index?.dates?.[d]) }}</option>
        </select>
      </div>
    </header>

    <p v-if="day" class="mt-1 text-xs text-mute">
      訊號日 {{ day.date }} → 交易日 {{ day.tradeDate }} · 參數 {{ day.configVersion }}
      <span v-if="day.filledAt"> · 補算 {{ fmtTaipeiTime(day.filledAt) }}</span>
      <span v-if="sample"> · 端點無法使用，以下是虛構的範例資料</span>
    </p>

    <p v-if="loading" class="mt-6 text-mute">讀取中…</p>
    <p v-else-if="!dates.length" class="mt-6 text-mute">還沒有收集到任何交易日。</p>
    <section v-else-if="empty" class="mt-6 rounded-md border border-hairline bg-panel p-4 text-mute">
      {{ date }} 尚無訊號（計分程式還沒跑完或這天沒有計分）。
    </section>

    <template v-else-if="day">
      <MarketPanel class="mt-4" :market="day.market" :sectors="day.sectors" :data-quality="day.dataQuality" />

      <nav class="mt-5 flex flex-wrap items-center gap-2" aria-label="策略分頁">
        <button
          v-for="t in TABS"
          :key="t.id"
          type="button"
          class="rounded-sm border px-3 py-1.5 text-sm"
          :class="tab === t.id ? 'border-gold bg-panel-raised text-paper' : 'border-hairline text-mute'"
          :aria-pressed="tab === t.id"
          @click="tab = t.id"
        >
          {{ t.label }} <span class="font-mono">({{ byTab[t.id].length }})</span>
        </button>
        <label class="ml-auto flex items-center gap-1.5 text-sm text-mute">
          <input v-model="grouped" type="checkbox" /> 依類股分組
        </label>
        <button
          type="button"
          class="rounded-sm border px-3 py-1.5 text-sm"
          :class="tab === 'PARAMS' ? 'border-gold bg-panel-raised' : 'border-hairline text-mute'"
          @click="tab = 'PARAMS'"
        >
          參數
        </button>
      </nav>

      <ParamsPanel v-if="tab === 'PARAMS'" class="mt-3" :config="config" :config-sample="configSample" :day="day" />
      <template v-else>
        <p v-if="tab === 'OTHER' && !showOther" class="mt-3 text-sm text-mute">
          多空拉鋸、無優勢的股票，不建議操作。
          <button type="button" class="text-gold underline" @click="showOther = true">展開 {{ byTab.OTHER.length }} 檔</button>
        </p>
        <SignalList v-else class="mt-3" :signals="byTab[tab]" :grouped="grouped" />
        <ExcludedList v-if="tab === 'OTHER'" class="mt-4" :excluded="day.excluded" />
      </template>
    </template>
  </main>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import MarketPanel from './components/MarketPanel.vue';
import SignalList from './components/SignalList.vue';
import ParamsPanel from './components/ParamsPanel.vue';
import ExcludedList from './components/ExcludedList.vue';
import { fmtTaipeiTime } from './lib/format.js';
import { loadConfig, loadIndex, loadSignals } from './lib/api.js';
import { mockDay } from './mock/index.js';
import { availableDates, dateOptionLabel, defaultDate } from './lib/dates.js';
import { TABS, splitByTab } from './lib/sort.js';

const index = ref(null);
const indexSample = ref(false);
const date = ref(null);
const day = ref(null);
const empty = ref(false);
const signalsSample = ref(false);
const loading = ref(true);
const errors = ref([]);
const config = ref(null);
const configSample = ref(false);
const tab = ref('S1');
const grouped = ref(false);
const showOther = ref(false);

const dates = computed(() => availableDates(index.value));
const byTab = computed(() => splitByTab(day.value?.signals));
const sample = computed(() => indexSample.value || signalsSample.value);
const sampleReason = computed(() => errors.value.join('；'));

async function loadDay(d) {
  if (!d) return;
  loading.value = true;
  // 索引是範例資料時，訊號也直接用範例，避免混用真實與虛構資料
  const r = indexSample.value ? { day: mockDay(d), empty: false, sample: true } : await loadSignals(d);
  day.value = r.day;
  empty.value = r.empty;
  signalsSample.value = r.sample;
  if (r.error) errors.value.push(`訊號：${r.error}`);
  loading.value = false;
}

onMounted(async () => {
  const [ir, cr] = await Promise.all([loadIndex(), loadConfig()]);
  index.value = ir.index;
  indexSample.value = ir.sample;
  if (ir.error) errors.value.push(`索引：${ir.error}`);
  config.value = cr.config;
  configSample.value = cr.sample;
  date.value = defaultDate(ir.index);
  if (!date.value) loading.value = false;
});

watch(date, (d) => {
  showOther.value = false;
  loadDay(d);
});
</script>
