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
      <!-- 第 1 行：代號、名稱、收盤價與漲跌（粗體，緊跟名稱）｜產業、市場 -->
      <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span class="text-mute" aria-hidden="true">{{ open ? '▾' : '▸' }}</span>
        <span class="font-mono text-lg font-bold">{{ signal.code }}</span>
        <span class="text-lg font-bold">{{ signal.name }}</span>
        <span class="whitespace-nowrap font-mono text-lg font-bold sm:text-xl" :class="toneClass(signal.changePct)">
          {{ fmtPrice(signal.close) }}<span class="ml-0.5 text-sm font-normal">元</span>
          <span class="ml-1.5">{{ changeArrow(signal.changePct) }}{{ fmtPct(signal.changePct) }}</span>
        </span>
        <span class="text-xs text-mute">{{ signal.industry || '未分類' }} · {{ signal.market === 'TPEx' ? '上櫃' : '上市' }}</span>
        <span
          v-for="h in signal.hotSectors ?? []"
          :key="h"
          class="rounded-sm bg-panel-raised px-1.5 text-xs text-crest"
          >{{ h }}</span
        >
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
          :href="stockViewUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="text-sm text-(--nd-accent) underline"
          :title="`在 stock_view 看 ${signal.code} ${signal.name} 的圖表`"
          ><i class="pi pi-chart-line text-xs" aria-hidden="true"></i> K 線圖 ↗</a
        >
        <a
          :href="stockChipUrl(signal.code)"
          target="_blank"
          rel="noopener noreferrer"
          class="text-sm text-(--nd-accent) underline"
          >個股籌碼頁 ↗</a
        >
      </span>
    </div>

    <div v-if="open" class="space-y-7 border-t border-hairline px-4 py-5 sm:px-5">
      <Message v-if="high" severity="error" size="small">風險高：不建議操作，僅列出供記錄。</Message>

      <OutcomeDetail v-if="outcome" :outcome="outcome" :trade-date="tradeDate" />

      <!-- 進場條件：給小白看，百分比換成實際價格，重點（價位、不做、停損）放大標色 -->
      <section>
        <h4 class="mb-2 text-base font-bold">明天怎麼做</h4>
        <template v-if="signal.entry">
          <p v-if="signal.position === 'none'" class="mb-2 text-sm font-bold text-gold">
            <i class="pi pi-ban mr-1" aria-hidden="true" />系統建議：不做。下面的規則只供參考，不是叫你進場。
          </p>
          <p class="mb-3 text-sm">
            方向：<strong :class="isShort ? 'text-ebb' : 'text-surge'">{{ isShort ? '放空（先賣後買）' : '做多（先買後賣）' }}</strong>
            <span class="text-mute">・價格以今天收盤 {{ fmtPrice(signal.close) }} 元換算</span>
          </p>
          <!-- 放空條件逐項對照（2026-12-25 起：漲 ≥ 3%、倒貨壓力 ≥ 50、承接力 < 50） -->
          <p v-if="isShort && shortRule" class="mb-3 rounded-md border border-hairline px-3 py-2 text-xs">
            <span class="font-bold">為什麼列放空：</span>{{ shortRule }}
          </p>
          <ol class="space-y-3 text-sm">
            <li class="rounded-md border border-(--nd-accent)/40 bg-(--nd-accent)/5 px-3 py-2.5">
              <div class="text-xs text-mute"><i class="pi pi-sliders-h mr-1.5" aria-hidden="true" />① 先看開盤價</div>
              <div class="mt-1">
                開在 <strong class="font-mono text-base text-(--nd-accent) sm:text-lg">{{ fmtPrice(px?.openLo) }} ～ {{ fmtPrice(px?.openHi) }} 元</strong> 之間才考慮
                <span class="text-xs text-mute">（開盤漲幅 {{ fmtRange(signal.entry.openRangePct) }}）</span>
              </div>
              <div v-if="px?.skipAbove != null" class="mt-1.5 font-bold text-surge">
                <i class="pi pi-ban mr-1" aria-hidden="true" />開盤超過 <span class="font-mono">{{ fmtPrice(px.skipAbove) }} 元</span>（+{{ signal.entry.skipIfOpenAbovePct }}%）就不做
              </div>
            </li>
            <li class="px-3">
              <div class="text-xs text-mute"><i class="pi pi-play mr-1.5" aria-hidden="true" />② 什麼時候進場</div>
              <div class="mt-1 font-bold">{{ signal.entry.trigger }}</div>
            </li>
            <li class="rounded-md border border-surge/50 bg-surge/5 px-3 py-2.5">
              <div class="text-xs text-mute"><i class="pi pi-stop-circle mr-1.5 text-surge" aria-hidden="true" />③ 停損（一定要做）</div>
              <div class="mt-1 font-bold text-surge">{{ signal.entry.stopLoss }}</div>
              <div v-if="px?.stopExample" class="mt-1">
                例：用 <span class="font-mono">{{ fmtPrice(px.stopExample.entry) }}</span> 元{{ isShort ? '放空' : '買進' }}，{{ isShort ? '漲到' : '跌到' }}
                <strong class="font-mono text-base text-surge">{{ fmtPrice(px.stopExample.stop) }} 元</strong> 就{{ isShort ? '買回' : '賣出' }}
              </div>
            </li>
            <li class="px-3">
              <div class="text-xs text-mute"><i class="pi pi-sign-out mr-1.5" aria-hidden="true" />④ 出場</div>
              <div class="mt-1 font-bold">{{ signal.entry.exit }}<span class="font-normal text-mute">・隔日沖不留到隔天</span></div>
            </li>
          </ol>
          <p v-if="px?.limitUp != null" class="mt-3 text-xs text-mute">
            參考：明天的漲停價 <span class="font-mono">{{ fmtPrice(px.limitUp) }}</span> 元（最多只會漲到這裡）
          </p>
        </template>
        <p v-else class="text-sm text-mute">這檔沒有進場規則（{{ signal.label }}），不建議操作。</p>
      </section>

      <FactorTable title="倒貨壓力" kind="pressure" :total="signal.pressure" :factors="signal.factors?.pressure" />
      <FactorTable title="承接力" kind="support" :total="signal.support" :factors="signal.factors?.support" />
      <FactorTable title="當沖風險" kind="risk" :total="signal.risk" :factors="signal.factors?.risk" />
      <BranchTable :branches="signal.branches" :close="signal.close" />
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
  POSITION_TAG, STRATEGY_ICON, shortRuleText, changeTone, entryPrices, flagHint, fmtInt, fmtTaipeiClock, fmtPct, fmtPrice, fmtRange, fmtScore, positionLabel, riskLabel, topRiskFactors, scoreTone,
} from '../lib/format.js';
import { isHighRisk } from '../lib/sort.js';
import { branchSummary, cardId } from '../lib/branches.js';
import { buildStockViewUrl, stockChipUrl } from '../../config.js';

const props = defineProps({ signal: { type: Object, required: true }, outcome: Object, tradeDate: String, signalDate: String });
const open = ref(false);

const TONE = { up: 'text-surge', down: 'text-ebb', flat: 'text-mute' };
const toneClass = (v) => TONE[changeTone(v)];
// 漲紅▲、跌綠▼：顏色之外再用箭頭區分，色弱也看得出來
const changeArrow = (v) => (v > 0 ? '▲ ' : v < 0 ? '▼ ' : '');

const high = computed(() => isHighRisk(props.signal));
const isShort = computed(() => props.signal.entry?.side === 'short');
const px = computed(() => entryPrices(props.signal));
// K 線圖連結帶上訊號：stock_view 會標出訊號日、T+1、進場區間與停損線（只有 S1／S2 有方向）
const stockViewUrl = computed(() =>
  buildStockViewUrl(props.signal.code, {
    date: props.signalDate,
    side: px.value?.side,
    lo: px.value?.openLo,
    hi: px.value?.openHi,
    stopPct: px.value?.stopPct,
  }),
);
// 分數塊上色：門檻來自設定檔（App 用 provide 傳下來）
const config = inject('ndConfig', ref(null));
const shortRule = computed(() => shortRuleText(props.signal, config.value));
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
