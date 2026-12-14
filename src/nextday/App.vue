<template>
  <main class="mx-auto max-w-5xl px-3 py-4 sm:px-5 sm:py-6">
    <header class="flex flex-wrap items-center gap-x-3 gap-y-2">
      <h1 class="font-display text-xl sm:text-2xl">隔日沖觀察清單</h1>
      <Tag v-if="viewSample" v-tooltip.bottom="sampleReason" severity="warn" value="範例資料" />
      <Tag
        v-if="view === 'LIST' && day?.historical"
        v-tooltip.bottom="'以本機回補資料事後重建的訊號，不是當天盤後即時產生'"
        severity="info"
        value="歷史重建"
      />
    </header>

    <Tabs v-model:value="view" class="mt-3" scrollable>
      <TabList>
        <Tab v-for="v in VIEWS" :key="v.id" :value="v.id" class="px-3 py-2.5 text-sm sm:px-4 sm:text-base">{{ v.label }}</Tab>
      </TabList>
    </Tabs>
    <Message v-if="viewSample" class="mt-3" severity="warn" size="small" variant="simple">
      資料來源暫時無法使用，這一頁顯示的是虛構的範例資料。
    </Message>

    <!-- 每日清單 -->
    <section v-if="view === 'LIST'">
      <div class="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <label for="nd-date" class="text-sm text-mute">訊號日</label>
        <Select
          v-model="date"
          input-id="nd-date"
          :options="dateOptions"
          option-label="label"
          option-value="value"
          :disabled="!dates.length"
          class="min-w-64 font-mono"
          aria-label="訊號日"
        />
        <span v-if="day" class="text-xs text-mute">
          收盤後產生 → 要在 {{ day.tradeDate }} 操作 · 參數 {{ day.configVersion }}
          <span v-if="day.filledAt"> · 補算 {{ fmtTaipeiTime(day.filledAt) }}</span>
        </span>
      </div>

      <p v-if="loading" class="mt-6 text-mute">讀取中…</p>
      <p v-else-if="!dates.length" class="mt-6 text-mute">還沒有收集到任何交易日。</p>
      <Card v-else-if="empty" class="mt-6">
        <template #content>
          <p class="text-mute">{{ date }} 尚無訊號（計分程式還沒跑完或這天沒有計分）。</p>
        </template>
      </Card>

      <template v-else-if="day">
        <MarketPanel class="mt-4" :market="day.market" :sectors="day.sectors" :data-quality="day.dataQuality" />

        <div class="mt-6 flex flex-wrap items-center gap-3">
          <SelectButton
            v-model="tab"
            :options="tabOptions"
            option-label="label"
            option-value="value"
            :allow-empty="false"
            aria-label="策略分頁"
          />
          <label class="ml-auto flex items-center gap-2 text-sm text-mute">
            <Checkbox v-model="grouped" binary input-id="nd-grouped" /> 依類股分組
          </label>
        </div>
        <Message v-if="outcomesError" class="mt-3" severity="warn" size="small" variant="simple">
          隔天結果暫時讀不到，稍後再試。
        </Message>
        <p v-if="outcomes" class="mt-2 text-xs text-mute">
          已有 {{ day.tradeDate }} 的實際結果，每檔下方會顯示「隔天」怎麼走（近似值）。
        </p>

        <p v-if="tab === 'OTHER' && !showOther" class="mt-4 text-sm text-mute">
          多空拉鋸、無優勢的股票，不建議操作。
          <Button link class="p-0!" :label="`展開 ${byTab.OTHER.length} 檔`" @click="showOther = true" />
        </p>
        <SignalList
          v-else
          class="mt-4"
          :signals="byTab[tab]"
          :grouped="grouped"
          :outcomes="outcomeByCode"
          :trade-date="day.tradeDate"
        />
        <ExcludedList v-if="tab === 'OTHER'" class="mt-5" :excluded="day.excluded" />
      </template>
    </section>

    <ReportPanel v-else-if="view === 'REPORT'" class="mt-5" :report="report.data" :empty="report.empty" />
    <BranchStatsPanel v-else-if="view === 'BRANCHES'" class="mt-5" :stats="branchStats.data" :empty="branchStats.empty" :aggregate="replayAggregate" />
    <ParamsPanel v-else class="mt-5" :config="config" :config-sample="configSample" :day="day" />
  </main>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import MarketPanel from './components/MarketPanel.vue';
import SignalList from './components/SignalList.vue';
import ParamsPanel from './components/ParamsPanel.vue';
import ExcludedList from './components/ExcludedList.vue';
import ReportPanel from './components/ReportPanel.vue';
import BranchStatsPanel from './components/BranchStatsPanel.vue';
import Button from 'primevue/button';
import Card from 'primevue/card';
import Checkbox from 'primevue/checkbox';
import Message from 'primevue/message';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import Tabs from 'primevue/tabs';
import Tag from 'primevue/tag';
import { fmtTaipeiTime } from './lib/format.js';
import {
  loadBranchStats, loadConfig, loadIndex, loadOutcomes, loadReport, loadSignals, sampleOutcomes,
} from './lib/api.js';
import { mockDay } from './mock/index.js';
import { availableDates, dateOptionLabel, defaultDate } from './lib/dates.js';
import { TABS, splitByTab } from './lib/sort.js';
import { outcomeMap } from './lib/outcome.js';

const VIEWS = [
  { id: 'LIST', label: '每日清單' },
  { id: 'REPORT', label: '驗證報表' },
  { id: 'BRANCHES', label: '觀察分點' },
  { id: 'PARAMS', label: '參數' },
];

const view = ref('LIST');
const index = ref(null);
const indexSample = ref(false);
const date = ref(null);
const day = ref(null);
const empty = ref(false);
const signalsSample = ref(false);
const outcomes = ref(null);
const outcomesError = ref(false);
const loading = ref(true);
const errors = ref([]);
const config = ref(null);
const configSample = ref(false);
const tab = ref('S1');
const grouped = ref(false);
const showOther = ref(false);
const report = reactive({ data: null, empty: false, sample: false, loaded: false });
const branchStats = reactive({ data: null, empty: false, sample: false, loaded: false });

const dates = computed(() => availableDates(index.value));
const replayAggregate = computed(() => (configSample.value ? 'mean' : config.value?.pressure?.replay?.aggregate ?? 'mean'));
const byTab = computed(() => splitByTab(day.value?.signals));
const dateOptions = computed(() => dates.value.map((d) => ({ value: d, label: dateOptionLabel(d, index.value?.dates?.[d]) })));
const tabOptions = computed(() => TABS.map((t) => ({ value: t.id, label: `${t.label} (${byTab.value[t.id].length})` })));
const outcomeByCode = computed(() => outcomeMap(outcomes.value));
const viewSample = computed(() => {
  if (view.value === 'REPORT') return report.sample;
  if (view.value === 'BRANCHES') return branchStats.sample;
  if (view.value === 'PARAMS') return configSample.value;
  return indexSample.value || signalsSample.value;
});
const sampleReason = computed(() => errors.value.join('；'));

async function loadDay(d) {
  if (!d) return;
  loading.value = true;
  // 索引或訊號是範例資料時，結果也直接用範例，避免混用真實與虛構資料
  const r = indexSample.value ? { day: mockDay(d), empty: false, sample: true } : await loadSignals(d);
  day.value = r.day;
  empty.value = r.empty;
  signalsSample.value = r.sample;
  if (r.error) errors.value.push(`訊號：${r.error}`);

  outcomes.value = null;
  outcomesError.value = false;
  if (r.sample) {
    outcomes.value = sampleOutcomes(d);
  } else if (r.day) {
    // 訊號是真實資料時，結果讀取失敗就不顯示，不拿範例結果配真實訊號
    const o = await loadOutcomes(d);
    outcomes.value = o.sample ? null : o.data;
    outcomesError.value = o.sample;
    if (o.error) errors.value.push(`結果：${o.error}`);
  }
  loading.value = false;
}

async function ensureLoaded(target, loader, label) {
  if (target.loaded) return;
  target.loaded = true;
  const r = await loader();
  Object.assign(target, { data: r.data, empty: r.empty, sample: r.sample });
  if (r.error) errors.value.push(`${label}：${r.error}`);
}

watch(view, (v) => {
  if (v === 'REPORT') ensureLoaded(report, loadReport, '報表');
  if (v === 'BRANCHES') ensureLoaded(branchStats, loadBranchStats, '分點');
});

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
