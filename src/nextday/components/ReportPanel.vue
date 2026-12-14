<template>
  <section class="space-y-5">
    <Message v-if="empty" severity="secondary">還沒有驗證結果。隔天收盤後（約 18:50）才會計算。</Message>
    <template v-else-if="report">
      <Card :pt="{ body: { class: 'p-4 sm:p-5 gap-0' } }">
        <template #content>
        <h2 class="font-display text-lg">驗證報表：這些訊號過去實際做的話，成績如何？</h2>
        <p class="mt-1 text-sm text-mute">
          期間 {{ report.from }} ~ {{ report.to }}（{{ report.days }} 個訊號日）· 每次成本 {{ report.costPct }}%（手續費＋證交稅）
          · 更新 {{ fmtTaipeiTime(report.generatedAt) }}
        </p>
        <Message class="mt-3" severity="warn" size="small">
          沒有每分鐘的價格，結果是<b>保守近似</b>：假設用開盤價進場；當天只要碰到停損價就算停損。
        </Message>
        </template>
      </Card>

      <GlossaryPanel
        :terms="['進場', '停損', '賺錢比例（勝率）', '平均每次賺賠（期望值）', '最慘一次', '成本 0.435%', '建議要做的做多', '對照組', '部位建議', '保守近似', '樣本不足', '即時／歷史重建']"
      />

      <div v-if="groupId !== 'trend'" class="flex flex-wrap items-center gap-3">
        <span class="text-sm text-mute">資料來源</span>
        <SelectButton
          v-model="segment"
          :options="segOptions"
          option-label="label"
          option-value="id"
          option-disabled="disabled"
          :allow-empty="false"
          size="small"
          aria-label="資料來源"
        />
      </div>
      <Tabs v-model:value="groupId" scrollable>
        <TabList>
          <Tab v-for="g in GROUP_TABS" :key="g.id" :value="g.id">{{ g.label }}</Tab>
        </TabList>
      </Tabs>
      <p v-if="groupId === 'control'" class="text-sm text-mute">
        這是最重要的比較。「建議要做的 S1 做多」是系統真的會叫你下單的做多股票（已扣掉建議「不做」的）。
        對照組是同一天也漲 6% 以上、量也夠、可以當沖，但觀察分點沒有大買的股票，用同樣的做多規則計算。
        建議要做的成績要比對照組好，追分點才有意義。最下面的「全部 S1」只當參考。
      </p>
      <p v-if="groupId === 'position'" class="text-sm text-mute">
        系統對每檔股票建議投入多少：全倉、半倉，或乾脆不做。如果「不做」那組的成績真的比較差，代表這個建議有幫你避開虧損。
      </p>
      <p v-if="groupId === 'riskLevel'" class="text-sm text-mute">
        如果「風險高」的成績明顯比「風險低」差，代表風險分數有用。
      </p>

      <TrendReport v-if="groupId === 'trend'" :report="report" />
      <p v-else-if="!rows.length" class="text-sm text-mute">這個分組在「{{ segLabel }}」範圍內沒有資料。</p>
      <Card v-else :pt="{ body: { class: 'p-4 sm:p-5 gap-0' } }">
        <template #content>
          <p class="mb-2 text-xs text-mute sm:hidden">表格可以左右滑動 →</p>
          <DataTable :value="rows" data-key="key" scrollable table-style="min-width: 44rem" :row-class="rowClass" class="text-sm">
            <Column header="分組" frozen class="min-w-36">
              <template #body="{ data: r }">
                <span v-if="isSecondaryRow(groupId, r.key)" class="block text-xs text-mute">參考</span>
                <span :class="isSecondaryRow(groupId, r.key) ? 'text-mute' : 'font-bold'">{{ groupKeyLabel(groupId, r.key) }}</span>
                <Tag v-if="isSampleShort(r)" severity="warn" value="樣本不足" class="mt-1 block w-fit text-xs" />
              </template>
            </Column>
            <Column header="檔數" body-class="text-right font-mono" :pt="RIGHT">
              <template #body="{ data: r }">{{ fmtInt(r.count) }}</template>
            </Column>
            <Column header="進場次數" body-class="text-right font-mono" :pt="RIGHT">
              <template #body="{ data: r }">
                {{ fmtInt(r.entered) }}<span v-if="r.stopped" class="block text-xs text-mute">停損 {{ r.stopped }}</span>
              </template>
            </Column>
            <Column header="賺錢比例" body-class="text-right font-mono" :pt="RIGHT">
              <template #body="{ data: r }">{{ fmtPct(r.winRate, { digits: 1, sign: false }) }}</template>
            </Column>
            <Column header="平均每次" body-class="text-right font-mono" :pt="RIGHT">
              <template #body="{ data: r }">
                <span class="text-base" :class="tone(r.avgNetPct)">{{ fmtPct(r.avgNetPct) }}</span>
                <span class="block text-xs text-mute">{{ yuan(r.avgNetPct) }}</span>
              </template>
            </Column>
            <Column header="最慘一次" body-class="text-right font-mono" :pt="RIGHT">
              <template #body="{ data: r }">
                <span :class="r.maxLossPct < 0 ? 'text-ebb' : 'text-mute'">{{ fmtPct(r.maxLossPct) }}</span>
                <span class="block text-xs text-mute">{{ yuan(r.maxLossPct) }}</span>
              </template>
            </Column>
            <Column header="全部加總" body-class="text-right font-mono" :pt="RIGHT">
              <template #body="{ data: r }">
                <span :class="tone(r.sumNetPct)">{{ r.entered ? fmtPct(r.sumNetPct) : '—' }}</span>
              </template>
            </Column>
          </DataTable>

          <h3 class="mt-6 text-base font-bold">白話說明</h3>
          <ul class="mt-2 space-y-3 text-sm">
            <li v-for="r in rows" :key="r.key" :class="isSecondaryRow(groupId, r.key) || isSampleShort(r) ? 'text-mute' : ''">
              {{ describeRow(r, groupId) }}
              <span v-if="isSampleShort(r)" class="text-gold">（樣本不足，不能下結論）</span>
            </li>
          </ul>
        </template>
      </Card>
      <p v-if="groupId !== 'trend'" class="text-xs text-mute">金額是以每次投入 10 萬元換算的參考值，未計券商手續費折扣。</p>

      <RecentOutcomes :items="report.recent" />
    </template>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import Card from 'primevue/card';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Message from 'primevue/message';
import SelectButton from 'primevue/selectbutton';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import Tabs from 'primevue/tabs';
import Tag from 'primevue/tag';
import GlossaryPanel from './GlossaryPanel.vue';
import RecentOutcomes from './RecentOutcomes.vue';
import TrendReport from './TrendReport.vue';
import { changeTone, fmtInt, fmtPct, fmtTaipeiTime } from '../lib/format.js';
import {
  GROUP_TABS, SEGMENTS, availableSegments, describeRow, fmtYuan, groupKeyLabel, isSampleShort, isSecondaryRow, perCapital,
  rowsFor,
} from '../lib/outcome.js';

const props = defineProps({ report: Object, empty: Boolean });

const segIds = computed(() => availableSegments(props.report).map((s) => s.id));
const segment = ref('all');
watch(
  segIds,
  (ids) => {
    if (ids.length && !ids.includes(segment.value)) segment.value = ids[0];
  },
  { immediate: true },
);
// 沒有資料的範圍不能選
const segOptions = computed(() => SEGMENTS.map((s) => ({ ...s, disabled: !segIds.value.includes(s.id) })));
const segLabel = computed(() => SEGMENTS.find((s) => s.id === segment.value)?.label);
const groupId = ref(GROUP_TABS[0].id);
const rows = computed(() => rowsFor(props.report, groupId.value, segment.value));

const TONE = { up: 'text-surge', down: 'text-ebb', flat: 'text-mute' };
const tone = (v) => TONE[changeTone(v)];
const RIGHT = { columnHeaderContent: { class: 'justify-end' } };
// 參考列淡一點；樣本足夠的列加金色左框
const rowClass = (r) => [isSecondaryRow(groupId.value, r.key) ? 'opacity-75' : '', isSampleShort(r) ? '' : 'border-l-2 border-gold'].join(' ');
const yuan = (pct) => (pct == null ? '' : `約 ${fmtYuan(perCapital(pct))}`);
</script>
