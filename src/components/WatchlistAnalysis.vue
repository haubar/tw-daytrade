<script setup>
// WatchlistAnalysis.vue — 自選股「查看資料」最上方的白話分析。
// 資料來自 /.netlify/functions/watchlist-analysis 的單一 item；順序：結論 → 警示 → 今天表現 → 趨勢 → 籌碼 → 觀察分點 → 隔天當沖 → 參考停損停利（ATR）→ 趨勢參考標籤 → 資料狀態。
import { computed } from 'vue';
import Term from './base/Term.vue';
import {
  DIRECTION_TEXT, MARKET_TONE, POSITION_TEXT, RISK_TEXT,
  atrMeaning, changeClass, fmtChange, fmtInt, fmtNetLots, fmtPrice, fmtPriceDiff, fmtShortDate, fmtShortRatio, fmtStreak,
  institutionMeaning, marginMeaning, netTone, nextdayCardUrl, pointsByTopic, priceDiff, shortRatioMeaning, shortRatioTone,
  toneText, trendLines, volumeMeaning, volumeTone,
} from '../utils/watchlistAnalysis.js';

const props = defineProps({
  item: { type: Object, required: true },
  date: { type: String, default: null },
  tradeDate: { type: String, default: null },
  market: { type: Object, default: null },
});

const points = (topic) => pointsByTopic(props.item.points, topic);
// 量能、籌碼的 info 重點和上面的數字列同一件事，只留有判斷（good／bad／warn）的那幾句。
const judgedPoints = (topic) => points(topic).filter((p) => p.tone !== 'info');
// 警示 points 常和 warnings 同一句，去掉重複。
const warningPoints = computed(() => points('警示').filter((p) => !(props.item.warnings ?? []).some((w) => p.text.startsWith(w.text))));
const diff = computed(() => priceDiff(props.item.price?.close, props.item.price?.changePct));
const chips = computed(() => props.item.chips ?? {});
const nextday = computed(() => props.item.nextday ?? {});
const position = computed(() => POSITION_TEXT[nextday.value.position] ?? null);
const risk = computed(() => RISK_TEXT[nextday.value.riskLevel] ?? null);
const hasWarnings = computed(() => (props.item.warnings?.length ?? 0) > 0 || warningPoints.value.length > 0);
const marginLine = computed(() => {
  const { marginChangeLots, margin5dPct } = chips.value;
  const parts = [];
  if (marginChangeLots != null) parts.push(`今天${marginChangeLots >= 0 ? '增加' : '減少'} ${fmtInt(Math.abs(marginChangeLots))} 張`);
  if (margin5dPct != null) parts.push(`近 5 天${margin5dPct >= 0 ? '增加' : '減少'} ${Math.abs(margin5dPct).toFixed(1)}%`);
  return parts.length ? parts.join('，') : '—';
});

const atrPlan = computed(() => props.item.atrPlan ?? null);
const dataStatus = computed(() => props.item.dataStatus ?? null);

const sectionClass = 'mt-3 rounded-lg border border-hairline bg-ink/40 p-3 sm:p-4';
const titleClass = 'm-0 text-[0.95rem] font-bold text-paper';
const pointClass = (tone) => (tone === 'info' ? 'text-paper' : `font-bold ${toneText(tone)}`);
const pointDot = { good: 'bg-surge', bad: 'bg-ebb', warn: 'bg-gold', info: 'bg-mute' };
</script>

<template>
  <div>
    <!-- 找不到資料 -->
    <p v-if="item.found === false" class="m-0 rounded-lg border border-gold/40 bg-gold/10 px-3 py-3 text-sm text-gold">
      {{ item.reason || '今天沒有這檔的分析資料。' }}
    </p>

    <template v-else>
      <!-- 一句話結論 -->
      <div class="rounded-lg border px-3 py-3 sm:px-4" :class="item.summary?.tone === 'good' ? 'border-surge/40 bg-surge/10' : item.summary?.tone === 'bad' ? 'border-ebb/40 bg-ebb/10' : 'border-hairline bg-ink/40'">
        <p class="m-0 text-[0.7rem] text-mute">一句話結論</p>
        <p class="m-0 mt-1 text-lg font-bold leading-snug sm:text-xl" :class="toneText(item.summary?.tone)">{{ item.summary?.text || '—' }}</p>
        <p class="m-0 mt-2 text-xs text-mute">
          依 <span class="font-mono text-paper">{{ fmtShortDate(date) }}</span> 收盤資料 ·
          「明天」指下一個交易日 <strong class="font-mono text-paper">{{ fmtShortDate(tradeDate) }}</strong>
          <template v-if="market?.label">
            · <Term term="大盤" />目前<strong :class="toneText(MARKET_TONE[market.state])">{{ market.label }}</strong>
          </template>
        </p>
      </div>

      <!-- 警示：放在結論正下方，最顯眼 -->
      <section v-if="hasWarnings" class="mt-3 rounded-lg border-2 border-gold/70 bg-gold/10 p-3 sm:p-4" aria-label="警示">
        <h4 class="m-0 text-[0.95rem] font-bold text-gold">⚠ 警示：交易前一定要看</h4>
        <ul class="m-0 mt-2 list-none space-y-2 p-0 text-sm">
          <li v-for="w in item.warnings" :key="w.text">
            <strong class="text-gold">{{ w.text }}</strong>
            <span v-if="w.hint" class="block text-xs leading-relaxed text-paper/85">{{ w.hint }}</span>
          </li>
          <li v-for="p in warningPoints" :key="p.text" class="font-bold" :class="toneText(p.tone === 'info' ? 'warn' : p.tone)">{{ p.text }}</li>
        </ul>
      </section>

      <!-- 今天表現 -->
      <section :class="sectionClass">
        <h4 :class="titleClass">今天表現</h4>
        <p class="m-0 mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span class="text-xs text-mute"><Term term="收盤價" /></span>
          <strong class="font-mono text-2xl" :class="changeClass(item.price?.changePct)">{{ fmtPrice(item.price?.close) }}</strong>
          <strong class="font-mono text-base" :class="changeClass(item.price?.changePct)">{{ fmtChange(item.price?.changePct) }}</strong>
          <span class="text-sm font-bold" :class="changeClass(item.price?.changePct)">比昨天{{ fmtPriceDiff(diff) }}</span>
        </p>
        <p class="m-0 mt-1 text-xs text-mute">
          開盤 <span class="font-mono text-paper">{{ fmtPrice(item.price?.open) }}</span> ·
          最高 <span class="font-mono text-paper">{{ fmtPrice(item.price?.high) }}</span> ·
          最低 <span class="font-mono text-paper">{{ fmtPrice(item.price?.low) }}</span>
        </p>
        <p class="m-0 mt-3 text-sm leading-relaxed">
          <Term term="成交量" />
          <strong v-if="item.volume?.label" class="ml-1" :class="toneText(volumeTone(item.volume.label))">{{ item.volume.label }}</strong>：
          <span class="text-paper/90">{{ volumeMeaning(item.volume) }}</span>
        </p>
        <ul v-if="judgedPoints('量能').length" class="m-0 mt-2 list-none space-y-1 p-0 text-sm">
          <li v-for="p in judgedPoints('量能')" :key="p.text" class="flex gap-2"><span class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full" :class="pointDot[p.tone] || 'bg-mute'" /><span :class="pointClass(p.tone)">{{ p.text }}</span></li>
        </ul>
      </section>

      <!-- 趨勢 -->
      <section :class="sectionClass">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h4 :class="titleClass">趨勢</h4>
          <strong v-if="item.trend?.label" class="text-sm" :class="toneText(item.trend.tone)">{{ item.trend.label }}</strong>
        </div>
        <p class="m-0 mt-2 text-xs text-mute">
          <Term term="5 日線" /> <span class="font-mono text-paper">{{ fmtPrice(item.trend?.ma5) }}</span> ·
          <Term term="20 日線" /> <span class="font-mono text-paper">{{ fmtPrice(item.trend?.ma20) }}</span>
        </p>
        <ul class="m-0 mt-2 list-none space-y-1 p-0 text-sm">
          <li v-for="line in (points('趨勢').length ? [] : trendLines(item.trend))" :key="line.text" class="flex gap-2"><span class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full" :class="pointDot[line.tone]" /><span class="text-paper/90">{{ line.text }}</span></li>
          <li v-for="p in points('趨勢')" :key="p.text" class="flex gap-2"><span class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full" :class="pointDot[p.tone] || 'bg-mute'" /><span :class="pointClass(p.tone)">{{ p.text }}</span></li>
        </ul>
      </section>

      <!-- 籌碼 -->
      <section :class="sectionClass">
        <h4 :class="titleClass">籌碼：誰在買、誰在賣</h4>
        <dl class="m-0 mt-2 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt class="text-xs text-mute"><Term term="外資" /> 近 5 天</dt>
            <dd class="m-0">
              <strong :class="toneText(netTone(chips.foreign5Lots))">{{ fmtNetLots(chips.foreign5Lots) }}</strong>
              <span v-if="fmtStreak(chips.foreignStreak)" class="ml-2 text-xs" :class="toneText(netTone(chips.foreignStreak))">{{ fmtStreak(chips.foreignStreak) }}</span>
              <span class="block text-xs leading-relaxed text-mute">{{ institutionMeaning('foreign', chips.foreign5Lots, chips.foreignStreak) }}</span>
            </dd>
          </div>
          <div>
            <dt class="text-xs text-mute"><Term term="投信" /> 近 5 天</dt>
            <dd class="m-0">
              <strong :class="toneText(netTone(chips.trust5Lots))">{{ fmtNetLots(chips.trust5Lots) }}</strong>
              <span v-if="fmtStreak(chips.trustStreak)" class="ml-2 text-xs" :class="toneText(netTone(chips.trustStreak))">{{ fmtStreak(chips.trustStreak) }}</span>
              <span class="block text-xs leading-relaxed text-mute">{{ institutionMeaning('trust', chips.trust5Lots, chips.trustStreak) }}</span>
            </dd>
          </div>
          <div>
            <dt class="text-xs text-mute"><Term term="融資" />（散戶借錢買）</dt>
            <dd class="m-0">
              <strong class="text-paper">{{ marginLine }}</strong>
              <span class="block text-xs leading-relaxed text-mute">{{ marginMeaning(chips.marginChangeLots, chips.margin5dPct) }}</span>
            </dd>
          </div>
          <div>
            <dt class="text-xs text-mute"><Term term="券資比" /></dt>
            <dd class="m-0">
              <strong :class="toneText(shortRatioTone(chips.shortRatioPct))">{{ fmtShortRatio(chips.shortRatioPct) }}</strong>
              <span class="block text-xs leading-relaxed text-mute">{{ shortRatioMeaning(chips.shortRatioPct) }}</span>
            </dd>
          </div>
        </dl>
        <ul v-if="judgedPoints('籌碼').length" class="m-0 mt-3 list-none space-y-1 border-t border-hairline p-0 pt-2 text-sm">
          <li v-for="p in judgedPoints('籌碼')" :key="p.text" class="flex gap-2"><span class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full" :class="pointDot[p.tone] || 'bg-mute'" /><span :class="pointClass(p.tone)">{{ p.text }}</span></li>
        </ul>
      </section>

      <!-- 觀察分點 -->
      <section :class="sectionClass">
        <h4 :class="titleClass"><Term term="觀察分點" /> 今天的動作</h4>
        <ul v-if="item.branches?.length" class="m-0 mt-2 list-none space-y-1.5 p-0 text-sm">
          <li v-for="b in item.branches" :key="`${b.name}-${b.verb}`" class="flex flex-wrap items-baseline gap-x-2">
            <span class="text-paper">{{ b.name }}</span>
            <strong :class="b.verb === '買' ? 'text-surge' : 'text-ebb'">{{ b.verb === '買' ? '買進' : '賣出' }}</strong>
            <span class="font-mono text-paper">{{ b.label }}</span>
          </li>
        </ul>
        <p v-else class="m-0 mt-2 text-sm text-mute">今天 5 個觀察分點都沒有明顯進出這檔。</p>
        <ul v-if="points('分點').length" class="m-0 mt-2 list-none space-y-1 p-0 text-sm">
          <li v-for="p in points('分點')" :key="p.text" class="flex gap-2"><span class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full" :class="pointDot[p.tone] || 'bg-mute'" /><span :class="pointClass(p.tone)">{{ p.text }}</span></li>
        </ul>
      </section>

      <!-- 隔天當沖 -->
      <section :class="sectionClass">
        <h4 :class="titleClass"><Term term="隔天當沖" />（{{ fmtShortDate(tradeDate) }}）</h4>
        <ul v-if="points('當沖').length" class="m-0 mt-2 list-none space-y-1 p-0 text-sm">
          <li v-for="p in points('當沖')" :key="p.text" class="flex gap-2"><span class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full" :class="pointDot[p.tone] || 'bg-mute'" /><span :class="pointClass(p.tone)">{{ p.text }}</span></li>
        </ul>
        <p v-else class="m-0 mt-2 text-sm text-paper/90">{{ nextday.inList ? `在明天的隔天沖清單裡${nextday.label ? `：${nextday.label}` : ''}。` : '不在明天的隔天沖清單裡。' }}</p>
        <template v-if="nextday.inList">
          <p v-if="position" class="m-0 mt-2 text-sm">
            <Term term="部位" />：<strong :class="toneText(position.tone)">{{ position.label }}</strong>
            <span class="text-xs text-mute">（{{ position.note }}）</span>
          </p>
          <a :href="nextdayCardUrl(item.code)" class="mt-2 inline-block text-sm font-bold text-gold underline hover:text-paper">看隔天沖卡片：進場價、停損價怎麼設 →</a>
        </template>
        <template v-else>
          <p v-if="risk" class="m-0 mt-2 text-sm">
            如果要當沖，<Term term="風險等級" />：<strong class="text-base" :class="toneText(risk.tone)">{{ risk.label }}</strong>
            <span v-if="nextday.riskScore != null" class="ml-1 font-mono text-xs text-mute">（{{ Math.round(nextday.riskScore) }} 分，越高越危險）</span>
          </p>
          <ul v-if="nextday.riskReasons?.length && !points('當沖').length" class="m-0 mt-1 list-disc space-y-0.5 pl-5 text-xs text-mute">
            <li v-for="r in nextday.riskReasons" :key="r">{{ r }}</li>
          </ul>
        </template>
      </section>

      <!-- 參考停損停利（ATR）：從 sss 收進來；只是參考，不是買賣建議 -->
      <section v-if="atrPlan" :class="sectionClass" aria-label="參考停損停利">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h4 :class="titleClass">參考停損／停利（<Term term="ATR" />）</h4>
          <span class="text-[0.7rem] font-bold text-gold">只是參考，不是買賣建議</span>
        </div>
        <template v-if="atrPlan.available">
          <dl class="m-0 mt-2 grid grid-cols-3 gap-2 text-sm">
            <div><dt class="text-xs text-mute"><Term term="停損" />參考</dt><dd class="m-0 font-mono text-base font-bold text-ebb">{{ fmtPrice(atrPlan.stopLoss) }}</dd></div>
            <div><dt class="text-xs text-mute">今天收盤</dt><dd class="m-0 font-mono text-base text-paper">{{ fmtPrice(atrPlan.reference) }}</dd></div>
            <div><dt class="text-xs text-mute"><Term term="停利" />參考</dt><dd class="m-0 font-mono text-base font-bold text-surge">{{ fmtPrice(atrPlan.takeProfit) }}</dd></div>
          </dl>
          <p class="m-0 mt-2 text-xs leading-relaxed text-paper/90">{{ atrMeaning(atrPlan) }}</p>
          <p class="m-0 mt-1 text-xs leading-relaxed text-mute">
            <Term term="風險報酬比" /> 1：{{ atrPlan.riskReward }}。這組價位只用「最近波動多大」去算，沒有看趨勢、籌碼或消息，所以不代表現在適合買；結論偏弱時更不該照著買。
          </p>
          <p v-if="atrPlan.note" class="m-0 mt-1 text-xs font-bold text-gold">要留意：{{ atrPlan.note }}。</p>
        </template>
        <p v-else class="m-0 mt-2 text-sm text-mute">{{ atrPlan.reason }}</p>
      </section>

      <!-- 趨勢參考標籤 -->
      <section v-if="item.trendTags?.length" :class="sectionClass">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h4 :class="titleClass"><Term term="趨勢參考標籤" /></h4>
          <span class="text-[0.7rem] text-gold">只供參考，不是買賣建議</span>
        </div>
        <ul class="m-0 mt-2 list-none space-y-2 p-0 text-sm">
          <li v-for="tag in item.trendTags" :key="tag.id">
            <strong :class="toneText(DIRECTION_TEXT[tag.direction]?.tone)">{{ tag.name }}</strong>
            <span class="ml-1 text-xs" :class="toneText(DIRECTION_TEXT[tag.direction]?.tone)">{{ DIRECTION_TEXT[tag.direction]?.label }}</span>
            <span v-if="tag.horizon" class="ml-1 text-xs text-mute">· 看 {{ tag.horizon }}</span>
            <span v-if="tag.reasons?.length" class="block text-xs leading-relaxed text-mute">{{ tag.reasons.join('；') }}</span>
            <span v-if="tag.flags?.length" class="block text-xs text-gold">{{ tag.flags.join('；') }}</span>
          </li>
        </ul>
      </section>

      <!-- 資料狀態：資料日、算法版本、缺了哪些資料（docs/DATA_PRINCIPLES.md） -->
      <p v-if="dataStatus" class="m-0 mt-3 text-[0.7rem] leading-relaxed text-mute">
        資料日 <span class="font-mono">{{ dataStatus.asOf || '—' }}</span> · 分析版本 <span class="font-mono">{{ dataStatus.analysisVersion }}</span>
        <template v-if="atrPlan?.formulaVersion"> · ATR 公式 <span class="font-mono">{{ atrPlan.formulaVersion }}</span></template>
        · 價格用{{ dataStatus.priceBasis }}
        <template v-if="dataStatus.unknowns?.length"><br><span class="text-gold">這次缺的資料（以「不知道」處理，不當成 0）：{{ dataStatus.unknowns.join('、') }}</span></template>
      </p>
    </template>
  </div>
</template>
