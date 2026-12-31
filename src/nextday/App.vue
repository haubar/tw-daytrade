<template>
  <main class="mx-auto max-w-[1280px] px-3 py-4 sm:px-5 sm:py-6">
    <SiteNav current="nextday" class="mb-2" />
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

    <!-- 訊號日：每日清單與觀察分點共用 -->
    <div v-if="view === 'LIST' || view === 'BRANCHES'" class="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <label for="nd-date" class="text-sm text-mute">訊號日</label>
        <!-- 日曆挑選（2026-12-27 下拉改日曆：回測資料補到 2024 年後選項太多） -->
        <SignalDatePicker v-model="date" input-id="nd-date" :dates="pickDates" :marks="dateMarks" />
        <span v-if="date" class="text-sm" aria-live="polite">{{ weekdayLabel(date) }} · {{ dateSummary(index?.dates?.[date]) }}</span>
        <span v-if="view === 'LIST' && day" class="text-xs text-mute">
          收盤後產生 → 要在 {{ day.tradeDate }} 操作 · 參數 {{ day.configVersion }}
          <span v-if="day.filledAt"> · 補算 {{ fmtTaipeiTime(day.filledAt) }}</span>
        </span>
    </div>

    <!-- 當天資料來源沒抓齊（2026-12-30 富邦整站 410 那次，畫面上看不出來） -->
    <Message
      v-if="(view === 'LIST' || view === 'BRANCHES') && alert"
      class="mt-3"
      :severity="alert.failed.length ? 'error' : 'info'"
      role="status"
    >
      <p class="m-0 font-bold">
        {{ alert.failed.length ? (alert.today ? '今天有資料來源抓不到' : '這一天有資料來源沒抓到') : '今天的資料還在陸續公布' }}
      </p>
      <p v-if="alert.failed.length" class="m-0 mt-1 text-sm">抓不到：{{ alert.failed.join('、') }}</p>
      <p v-if="alert.pending.length" class="m-0 mt-1 text-sm">還沒公布：{{ alert.pending.join('、') }}</p>
      <p class="m-0 mt-1 text-sm">
        <template v-if="alert.branchMissing">少了分點資料，這天的訊號會變少或完全沒有<template v-if="alert.noSignals">（目前 0 檔）</template>。</template>
        <template v-else>用到這些資料的分數會標「缺」。</template>
        <template v-if="alert.today">晚上會再自動抓，最後一次在 23:30，抓到後清單會自動重算。</template>
        <template v-else>這天的清單不完整，參考時要打折扣。</template>
      </p>
    </Message>

    <!-- 富邦抓不到、改用備用站時要看得出來（2026-12-30 起有備用站） -->
    <Message v-if="(view === 'LIST' || view === 'BRANCHES') && backup" class="mt-3" severity="secondary" role="status">
      <p class="m-0 font-bold">這一天有資料是從備用站抓的</p>
      <p class="m-0 mt-1 text-sm">
        富邦抓不到，改用 {{ backup.hosts.join('、') }} 的同款頁面：{{ [...backup.labels, ...(backup.concentration ? ['個股集中度'] : [])].join('、') }}。
      </p>
      <p class="m-0 mt-1 text-xs text-mute">
        備用站和富邦用的是同一家資料商（MoneyDJ）的頁面。2026-12-22～29 共 5 天、17,576 筆分點資料逐筆比對，數字和富邦完全一樣。
      </p>
    </Message>

    <!-- 每日清單 -->
    <section v-if="view === 'LIST'">

      <!-- 選定的訊號日還沒有隔天結果時，先看上一次預測準不準 -->
      <PrevOutcomes v-if="!loading && prev.data" class="mt-4" :outcomes="prev.data" @open="openDate" />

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
          >
            <template #option="{ option }">
              <span class="inline-flex items-center gap-1.5 whitespace-nowrap text-sm sm:text-base">
                <i v-if="option.icon" :class="option.icon" class="text-xs sm:text-sm" aria-hidden="true" />{{ option.label }}
              </span>
            </template>
          </SelectButton>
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
          :signal-date="day.date"
        />
        <ExcludedList v-if="tab === 'OTHER'" class="mt-5" :excluded="day.excluded" />
      </template>

      <!-- 長期成績提醒：放在清單最下面（2026-12-17 克拉克要求不要放最上面） -->
      <LongRunWarning v-if="warning && !loading" class="mt-8" :warning="warning" show-link @open-report="openReport" />
    </section>

    <div v-else-if="view === 'REPORT'">
      <ReportPanel class="mt-5" :report="report.data" :empty="report.empty" />
      <LongRunWarning v-if="warning" class="mt-8" :warning="warning" />
    </div>
    <section v-else-if="view === 'BRANCHES'" class="mt-5 space-y-8">
      <BranchDayPanel
        :rows="branchDay.data"
        :date="branchDay.date"
        :sample="branchDay.sample"
        :stats="branchStats.data"
        :signals="day?.signals"
        :empty="branchDay.empty"
        @jump="jumpToSignal"
      />
      <div>
        <h2 class="mb-3 font-display text-lg">回吐率統計</h2>
        <BranchStatsPanel :stats="branchStats.data" :empty="branchStats.empty" :aggregate="replayAggregate" />
      </div>
    </section>
    <ParamsPanel v-else class="mt-5" :config="config" :config-sample="configSample" :day="day" />
  </main>
</template>

<script setup>
import SiteNav from '../components/SiteNav.vue';
import { backupNote, sourceAlert } from './lib/sources.js';
import { computed, nextTick, onMounted, provide, reactive, ref, watch } from 'vue';
import MarketPanel from './components/MarketPanel.vue';
import SignalList from './components/SignalList.vue';
import ParamsPanel from './components/ParamsPanel.vue';
import ExcludedList from './components/ExcludedList.vue';
import ReportPanel from './components/ReportPanel.vue';
import BranchStatsPanel from './components/BranchStatsPanel.vue';
import BranchDayPanel from './components/BranchDayPanel.vue';
import PrevOutcomes from './components/PrevOutcomes.vue';
import LongRunWarning from './components/LongRunWarning.vue';
import SignalDatePicker from './components/SignalDatePicker.vue';
import Button from 'primevue/button';
import Card from 'primevue/card';
import Checkbox from 'primevue/checkbox';
import Message from 'primevue/message';
import SelectButton from 'primevue/selectbutton';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import Tabs from 'primevue/tabs';
import Tag from 'primevue/tag';
import { STRATEGY_ICON, fmtTaipeiTime } from './lib/format.js';
import {
  loadBranchDay, loadBranchStats, loadConfig, loadIndex, loadOutcomes, loadReport, loadSignals, sampleBranchDay, sampleOutcomes,
} from './lib/api.js';
import { mockDay } from './mock/index.js';
import { availableDates, dateMark, dateSummary, defaultDate, pickableDates, prevOutcomeDate, weekdayLabel } from './lib/dates.js';
import { TABS, splitByTab, tabOf } from './lib/sort.js';
import { cardId } from './lib/branches.js';
import { longRunWarning, outcomeMap } from './lib/outcome.js';

const VIEWS = [
  { id: 'LIST', label: '每日清單' },
  { id: 'REPORT', label: '驗證報表' },
  { id: 'BRANCHES', label: '觀察分點' },
  { id: 'PARAMS', label: '參數' },
];

// 從驗證中心連進來的 #report：直接打開驗證報表
const view = ref(window.location.hash === '#report' ? 'REPORT' : 'LIST');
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
const branchDay = reactive({ data: null, empty: false, sample: false, date: null });
const prev = reactive({ date: null, data: null });

const dates = computed(() => availableDates(index.value));
const replayAggregate = computed(() => (configSample.value ? 'mean' : config.value?.pressure?.replay?.aggregate ?? 'mean'));
const byTab = computed(() => splitByTab(day.value?.signals));
const pickDates = computed(() => pickableDates(index.value));
const dateMarks = computed(() =>
  Object.fromEntries(pickDates.value.map((d) => [d, dateMark(index.value?.dates?.[d])]).filter(([, m]) => m)),
);
const tabOptions = computed(() =>
  TABS.map((t) => ({ value: t.id, label: `${t.label} (${byTab.value[t.id].length})`, icon: STRATEGY_ICON[t.id] })),
);
// 卡片的分數上色要用設定檔門檻
provide('ndConfig', config);
const outcomeByCode = computed(() => outcomeMap(outcomes.value));
const viewSample = computed(() => {
  if (view.value === 'REPORT') return report.sample;
  if (view.value === 'BRANCHES') return branchStats.sample || branchDay.sample;
  if (view.value === 'PARAMS') return configSample.value;
  return indexSample.value || signalsSample.value;
});
const alert = computed(() => (viewSample.value || !date.value ? null : sourceAlert(date.value, index.value?.dates?.[date.value])));
const backup = computed(() => (viewSample.value || !date.value ? null : backupNote(index.value?.dates?.[date.value])));
const sampleReason = computed(() => errors.value.join('；'));
const warning = computed(() => (report.sample ? null : longRunWarning(report.data)));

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

// 上一次預測的結果：選定日期還沒有結果時，讀前一個已有結果的訊號日
async function loadPrev(d) {
  const target = outcomes.value ? null : prevOutcomeDate(index.value, d);
  if (prev.date === target && (prev.data || !target)) return;
  Object.assign(prev, { date: target, data: null });
  if (!target) return;
  // 索引或訊號是範例資料時，結果也用範例，避免混用真實與虛構資料
  const o = indexSample.value || signalsSample.value ? { data: sampleOutcomes(target), sample: true } : await loadOutcomes(target);
  if (prev.date !== target) return; // 讀取期間又換了日期
  prev.data = o.sample && !indexSample.value && !signalsSample.value ? null : o.data;
}

function openReport() {
  view.value = 'REPORT';
  window.scrollTo({ top: 0 });
}

function openDate(d) {
  date.value = d;
  window.scrollTo({ top: 0 });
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
  // 長期警示要用報表數字，開頁就讀（不等切到報表頁）
  ensureLoaded(report, loadReport, '報表');
});

// 觀察分點頁：某天各分點的大買、大賣（切到這頁或換日期時才讀）
async function loadBranchDayFor(d) {
  if (!d || branchDay.date === d) return;
  Object.assign(branchDay, { data: null, empty: false, sample: false, date: d });
  // 索引是範例資料時，分點資料也用範例，避免混用真實與虛構資料
  const r = indexSample.value ? { data: sampleBranchDay(d), empty: false, sample: true } : await loadBranchDay(d);
  if (branchDay.date !== d) return; // 讀取期間又換了日期
  Object.assign(branchDay, { data: r.data, empty: r.empty, sample: r.sample });
  if (r.error) errors.value.push(`分點進出：${r.error}`);
}

watch([view, date], ([v, d]) => {
  if (v === 'BRANCHES') loadBranchDayFor(d);
});

/** 觀察分點頁點了股票的 Tag：切回每日清單的對應分頁，捲到那張卡片。 */
async function jumpToSignal(code) {
  const s = day.value?.signals?.find((x) => x.code === code);
  if (!s) return;
  tab.value = tabOf(s);
  if (tab.value === 'OTHER') showOther.value = true;
  view.value = 'LIST';
  await nextTick();
  await nextTick();
  const el = document.getElementById(cardId(code));
  if (!el) return;
  el.scrollIntoView({ block: 'start' });
  el.focus({ preventScroll: true });
  el.classList.add('nd-flash');
  setTimeout(() => el.classList.remove('nd-flash'), 2000);
}

// 從外部連進來的 #nd-card-代號（例如主畫面自選股的「看隔日沖卡片」）：第一次載入清單後跳到那張卡片
let pendingCard = /^#nd-card-([0-9A-Z]+)$/i.exec(window.location.hash)?.[1] ?? null;

watch(date, async (d) => {
  showOther.value = false;
  await loadDay(d);
  loadPrev(d);
  if (pendingCard) {
    const code = pendingCard;
    pendingCard = null;
    await jumpToSignal(code);
  }
});
</script>
