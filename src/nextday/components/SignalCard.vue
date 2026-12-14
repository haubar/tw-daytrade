<template>
  <article :id="cardId(signal.code)" class="scroll-mt-4" tabindex="-1">
  <Card
    class="border"
    :class="high ? 'border-surge bg-surge/5' : 'border-hairline'"
    :pt="{ body: { class: 'p-0 gap-0' } }"
  >
    <template #content>
    <button
      type="button"
      class="block w-full px-4 pb-2 pt-4 text-left sm:px-5 sm:pt-5"
      :aria-expanded="open"
      @click="open = !open"
    >
      <!-- 第 1 行：代號、名稱、產業、市場｜價格與漲幅 -->
      <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span class="text-mute" aria-hidden="true">{{ open ? '▾' : '▸' }}</span>
        <span class="font-mono font-bold">{{ signal.code }}</span>
        <span class="font-bold">{{ signal.name }}</span>
        <span class="text-xs text-mute">{{ signal.industry || '未分類' }} · {{ signal.market === 'TPEx' ? '上櫃' : '上市' }}</span>
        <span
          v-for="h in signal.hotSectors ?? []"
          :key="h"
          class="rounded-sm bg-panel-raised px-1.5 text-xs text-crest"
          >{{ h }}</span
        >
        <span class="ml-auto font-mono" :class="toneClass(signal.changePct)">
          {{ fmtPrice(signal.close) }} {{ fmtPct(signal.changePct) }}
        </span>
      </div>

      <!-- 第 2 行：結論 -->
      <div class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Tag
          :severity="positionTag.severity"
          :icon="positionTag.icon"
          :value="positionLabel(signal.position)"
          class="gap-2 px-3 py-1 text-lg font-bold sm:text-xl"
        />
        <span class="inline-flex items-center gap-1.5 text-base sm:text-lg">
          <i
            v-if="STRATEGY_ICON[signal.strategy]"
            :class="[STRATEGY_ICON[signal.strategy], signal.strategy === 'S2' ? 'text-ebb' : 'text-surge']"
            aria-hidden="true"
          />{{ signal.label }}
        </span>
      </div>

      <!-- 第 3 行：三個分數塊，窄螢幕也維持一排 -->
      <div class="mt-3 grid grid-cols-3 gap-2 sm:gap-3">
        <ScoreBlock label="承接力" icon="pi pi-shield" :value="fmtScore(signal.support)" :tone="tones.support" />
        <ScoreBlock label="倒貨壓力" icon="pi pi-arrow-down-right" :value="fmtScore(signal.pressure)" :tone="tones.pressure" />
        <ScoreBlock
          label="當沖風險"
          icon="pi pi-exclamation-triangle"
          :value="fmtScore(signal.risk)"
          :tag="riskLabel(signal.riskLevel)"
          :tone="tones.risk"
        />
      </div>

      <!-- 分點：哪些觀察分點買（放空訊號也列賣）了這檔 -->
      <p v-if="branchLine.items.length" class="mt-3 text-sm">
        <i class="pi pi-building mr-1 text-mute" aria-hidden="true" /><span class="text-mute">分點：</span>
        <template v-for="(b, i) in branchLine.items" :key="b.name">
          <span v-if="i" class="text-mute">{{ ' · ' }}</span>
          <span class="whitespace-nowrap"><span class="text-(--nd-accent)">{{ b.name }}</span>{{ ' ' }}<span :class="b.verb === '買' ? 'text-surge' : 'text-ebb'">{{ b.verb }}{{ ' ' }}<span class="font-mono">{{ b.amount }}</span></span></span>
        </template>
        <span v-if="branchLine.more" class="text-mute">{{ ` 等 ${branchLine.more} 家` }}</span>
      </p>

      <!-- 第 4 行：量、主要風險、標記 -->
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-mute sm:text-sm" :class="branchLine.items.length ? 'mt-1.5' : 'mt-3'">
        <span class="font-mono"><i class="pi pi-chart-bar mr-1" aria-hidden="true" />量 {{ fmtInt(signal.volumeLots) }} 張</span>
        <span v-if="topRisks.length" class="text-gold">
          <i class="pi pi-exclamation-circle mr-1" aria-hidden="true" />主要風險：{{ topRisks.join('、') }}
        </span>
        <FlagList :flags="shownFlags" />
        <!-- 有 updatedAt 時，「更新」旗標改成帶時間的「更新 20:45」 -->
        <Tag v-if="signal.updatedAt" v-tooltip.top="flagHint('更新')" severity="info" :value="`更新 ${fmtTaipeiClock(signal.updatedAt)}`" class="text-xs" />
        <Tag v-if="signal.backfilled" severity="warn" value="補算" class="text-xs" />
      </div>

      <!-- 趨勢參考標籤：單獨一行 -->
      <div v-if="signal.trendTags?.length" class="mt-2.5"><TrendTags :trend-tags="signal.trendTags" /></div>
    </button>

    <!-- 第 5 行：隔天結果｜K 線圖（stock_view）與富邦連結 -->
    <div class="flex flex-wrap items-center justify-between gap-2 px-4 pb-4 sm:px-5">
      <OutcomeBadge v-if="outcome" :outcome="outcome" />
      <span v-else></span>
      <span class="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1">
        <a
          :href="buildStockViewUrl(signal.code)"
          target="_blank"
          rel="noopener noreferrer"
          class="text-sm text-(--nd-accent) underline"
          :title="`在 stock_view 看 ${signal.code} ${signal.name} 的圖表`"
          ><i class="pi pi-chart-line text-xs" aria-hidden="true"></i> K 線圖 ↗</a
        >
        <a
          :href="signal.fubonUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="text-sm text-(--nd-accent) underline"
          >富邦個股頁 ↗</a
        >
      </span>
    </div>

    <div v-if="open" class="space-y-7 border-t border-hairline px-4 py-5 sm:px-5">
      <Message v-if="high" severity="error" size="small">風險高：不建議操作，僅列出供記錄。</Message>

      <OutcomeDetail v-if="outcome" :outcome="outcome" :trade-date="tradeDate" />

      <section>
        <h4 class="mb-2 text-base font-bold">進場條件</h4>
        <dl v-if="signal.entry" class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt class="text-mute">方向</dt>
          <dd>{{ signal.entry.side === 'short' ? '放空（先賣後買）' : '做多' }}</dd>
          <dt class="text-mute"><i class="pi pi-sliders-h mr-1.5" aria-hidden="true" />開盤漲幅</dt>
          <dd class="font-mono">{{ fmtRange(signal.entry.openRangePct) }}</dd>
          <template v-if="signal.entry.skipIfOpenAbovePct != null">
            <dt class="text-mute">不做</dt>
            <dd>開盤漲幅超過 <span class="font-mono">{{ signal.entry.skipIfOpenAbovePct }}%</span></dd>
          </template>
          <template v-if="signal.entry.limitUpPrice != null">
            <dt class="text-mute">T+1 漲停價</dt>
            <dd class="font-mono">{{ fmtPrice(signal.entry.limitUpPrice) }}</dd>
          </template>
          <dt class="text-mute"><i class="pi pi-play mr-1.5" aria-hidden="true" />觸發</dt>
          <dd>{{ signal.entry.trigger }}</dd>
          <dt class="text-mute"><i class="pi pi-stop-circle mr-1.5 text-surge" aria-hidden="true" />停損</dt>
          <dd>{{ signal.entry.stopLoss }}</dd>
          <dt class="text-mute"><i class="pi pi-sign-out mr-1.5" aria-hidden="true" />出場</dt>
          <dd>{{ signal.entry.exit }}</dd>
        </dl>
        <p v-else class="text-sm text-mute">沒有進場規則（{{ signal.label }}）。</p>
      </section>

      <FactorTable title="倒貨壓力" :total="signal.pressure" :factors="signal.factors?.pressure" />
      <FactorTable title="承接力" :total="signal.support" :factors="signal.factors?.support" />
      <FactorTable title="當沖風險" :total="signal.risk" :factors="signal.factors?.risk" />
      <BranchTable :branches="signal.branches" />
      <TrendTags :trend-tags="signal.trendTags" detail />
    </div>
    </template>
  </Card>
  </article>
</template>

<script setup>
import { computed, inject, ref } from 'vue';
import Card from 'primevue/card';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import FlagList from './FlagList.vue';
import FactorTable from './FactorTable.vue';
import BranchTable from './BranchTable.vue';
import OutcomeBadge from './OutcomeBadge.vue';
import OutcomeDetail from './OutcomeDetail.vue';
import ScoreBlock from './ScoreBlock.vue';
import TrendTags from './TrendTags.vue';
import {
  POSITION_TAG, STRATEGY_ICON, changeTone, flagHint, fmtInt, fmtTaipeiClock, fmtPct, fmtPrice, fmtRange, fmtScore, positionLabel, riskLabel, topRiskFactors, scoreTone,
} from '../lib/format.js';
import { isHighRisk } from '../lib/sort.js';
import { branchSummary, cardId } from '../lib/branches.js';
import { buildStockViewUrl } from '../../config.js';

const props = defineProps({ signal: { type: Object, required: true }, outcome: Object, tradeDate: String });
const open = ref(false);

const TONE = { up: 'text-surge', down: 'text-ebb', flat: 'text-mute' };
const toneClass = (v) => TONE[changeTone(v)];

const high = computed(() => isHighRisk(props.signal));
// 分數塊上色：門檻來自設定檔（App 用 provide 傳下來）
const config = inject('ndConfig', ref(null));
const tones = computed(() => {
  const opts = { labels: config.value?.labels, riskLevel: props.signal.riskLevel };
  return {
    support: scoreTone('support', props.signal.support, opts),
    pressure: scoreTone('pressure', props.signal.pressure, opts),
    risk: scoreTone('risk', props.signal.risk, opts),
  };
});
const positionTag = computed(() => POSITION_TAG[props.signal.position] ?? POSITION_TAG.none);
const shownFlags = computed(() => (props.signal.updatedAt ? (props.signal.flags ?? []).filter((f) => f !== '更新') : props.signal.flags));
const branchLine = computed(() => branchSummary(props.signal));
const topRisks = computed(() => topRiskFactors(props.signal.factors?.risk));
</script>
