<template>
  <section class="space-y-5">
    <p v-if="empty" class="rounded-md border border-hairline bg-panel p-4 text-mute">還沒有驗證結果。隔天收盤後（約 18:50）才會計算。</p>
    <template v-else-if="report">
      <header class="rounded-lg border border-hairline bg-panel p-4 sm:p-5">
        <h2 class="font-display text-lg">驗證報表：這些訊號過去實際做的話，成績如何？</h2>
        <p class="mt-1 text-sm text-mute">
          期間 {{ report.from }} ~ {{ report.to }}（{{ report.days }} 個訊號日）· 每次成本 {{ report.costPct }}%（手續費＋證交稅）
          · 更新 {{ fmtTaipeiTime(report.generatedAt) }}
        </p>
        <p class="mt-2 rounded-sm border border-gold/60 bg-gold/10 px-3 py-2 text-sm text-gold">
          ⚠ 沒有每分鐘的價格，結果是<b>保守近似</b>：假設用開盤價進場；當天只要碰到停損價就算停損。
        </p>
      </header>

      <GlossaryPanel
        :terms="['進場', '停損', '賺錢比例（勝率）', '平均每次賺賠（期望值）', '最慘一次', '成本 0.435%', '建議要做的做多', '對照組', '部位建議', '保守近似', '樣本不足', '即時／歷史重建']"
      />

      <div v-if="groupId !== 'trend'" class="flex flex-wrap items-center gap-2">
        <span class="text-sm text-mute">資料來源</span>
        <button
          v-for="s in SEGMENTS"
          :key="s.id"
          type="button"
          class="rounded-md border px-3 py-1.5 text-sm disabled:opacity-40"
          :class="segment === s.id ? 'border-gold bg-panel-raised' : 'border-hairline text-mute'"
          :disabled="!segIds.includes(s.id)"
          :title="segIds.includes(s.id) ? '' : '這個範圍還沒有資料'"
          @click="segment = s.id"
        >
          {{ s.label }}
        </button>
      </div>
      <div class="flex flex-wrap gap-2" role="tablist">
        <button
          v-for="g in GROUP_TABS"
          :key="g.id"
          type="button"
          role="tab"
          class="rounded-md border px-3 py-1.5 text-sm"
          :class="groupId === g.id ? 'border-gold bg-panel-raised' : 'border-hairline text-mute'"
          :aria-selected="groupId === g.id"
          @click="groupId = g.id"
        >
          {{ g.label }}
        </button>
      </div>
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
      <ul v-else class="space-y-4">
        <li
          v-for="r in rows"
          :key="r.key"
          class="rounded-lg border p-4 sm:p-5"
          :class="[
            isSampleShort(r) ? 'border-hairline' : 'border-gold/60',
            isSecondaryRow(groupId, r.key) ? 'bg-ink opacity-80' : 'bg-panel',
          ]"
        >
          <div class="flex flex-wrap items-center gap-2">
            <span v-if="isSecondaryRow(groupId, r.key)" class="text-xs text-mute">參考</span>
            <h3 :class="isSecondaryRow(groupId, r.key) ? 'text-sm text-mute' : 'font-bold'">{{ groupKeyLabel(groupId, r.key) }}</h3>
            <span v-if="isSampleShort(r)" class="rounded-sm border border-gold bg-gold/15 px-1.5 py-px text-xs font-bold text-gold">
              樣本不足，不能下結論
            </span>
          </div>
          <p class="mt-2 text-sm" :class="isSampleShort(r) ? 'text-mute' : ''">{{ describeRow(r, groupId) }}</p>
          <dl
            class="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3 sm:gap-3 lg:grid-cols-6"
            :class="isSampleShort(r) ? 'opacity-70' : ''"
          >
            <div class="rounded-md border border-hairline bg-ink/40 px-3 py-2">
              <dt class="text-xs text-mute">檔數</dt>
              <dd class="font-mono text-base sm:text-lg">{{ fmtInt(r.count) }}</dd>
            </div>
            <div class="rounded-md border border-hairline bg-ink/40 px-3 py-2">
              <dt class="text-xs text-mute">進場次數</dt>
              <dd class="font-mono text-base sm:text-lg">
                {{ fmtInt(r.entered) }}<span v-if="r.stopped" class="text-xs text-mute">（停損 {{ r.stopped }}）</span>
              </dd>
            </div>
            <div class="rounded-md border border-hairline bg-ink/40 px-3 py-2">
              <dt class="text-xs text-mute">賺錢比例</dt>
              <dd class="font-mono text-base sm:text-lg">{{ fmtPct(r.winRate, { digits: 1, sign: false }) }}</dd>
            </div>
            <div class="rounded-md border border-hairline bg-ink/40 px-3 py-2">
              <dt class="text-xs text-mute">平均每次賺賠</dt>
              <dd class="font-mono text-base sm:text-lg" :class="tone(r.avgNetPct)">
                {{ fmtPct(r.avgNetPct) }} <span class="block text-xs">{{ yuan(r.avgNetPct) }}</span>
              </dd>
            </div>
            <div class="rounded-md border border-hairline bg-ink/40 px-3 py-2">
              <dt class="text-xs text-mute">最慘一次</dt>
              <dd class="font-mono text-base sm:text-lg" :class="r.maxLossPct < 0 ? 'text-ebb' : 'text-mute'">
                {{ fmtPct(r.maxLossPct) }} <span class="block text-xs">{{ yuan(r.maxLossPct) }}</span>
              </dd>
            </div>
            <div class="rounded-md border border-hairline bg-ink/40 px-3 py-2">
              <dt class="text-xs text-mute">全部加總</dt>
              <dd class="font-mono text-base sm:text-lg" :class="tone(r.sumNetPct)">{{ r.entered ? fmtPct(r.sumNetPct) : '—' }}</dd>
            </div>
          </dl>
        </li>
      </ul>
      <p v-if="groupId !== 'trend'" class="text-xs text-mute">金額是以每次投入 10 萬元換算的參考值，未計券商手續費折扣。</p>

      <RecentOutcomes :items="report.recent" />
    </template>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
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
const segLabel = computed(() => SEGMENTS.find((s) => s.id === segment.value)?.label);
const groupId = ref(GROUP_TABS[0].id);
const rows = computed(() => rowsFor(props.report, groupId.value, segment.value));

const TONE = { up: 'text-surge', down: 'text-ebb', flat: 'text-mute' };
const tone = (v) => TONE[changeTone(v)];
const yuan = (pct) => (pct == null ? '' : `約 ${fmtYuan(perCapital(pct))}`);
</script>
