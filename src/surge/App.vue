<template>
  <main class="sg">
    <SiteNav current="surge" class="sg-sitenav" />
    <header class="sg-head">
      <h1>飆股賭場 <span class="sg-h1-tag">波段</span></h1>
      <p class="sg-lede">每天<strong>收盤後</strong>，挑出可能飆起來的股票。用在<strong>波段（幾天到幾週）</strong>，<strong>不是當沖</strong>。</p>
    </header>

    <aside class="sg-risk" aria-labelledby="sg-risk-title">
      <h2 id="sg-risk-title"><span aria-hidden="true">⚠</span> 先看風險</h2>
      <ul>
        <li><strong>賺錢機率約四成</strong>：「可以追」那組過去 {{ chaseLv.exitWinRate }}% 會賺，靠賺的那幾次賺比較多。</li>
        <li><strong>每 3 次約 1 次停損</strong>：「可以追」那組 {{ chaseLv.stoppedPct }}% 會碰到 −{{ cfg.exit.stopPct }}% 停損；跳空大跌會賠超過 {{ cfg.exit.stopPct }}%。</li>
        <li><strong>漲停常常買不到</strong>：隔天收盤鎖漲停就放棄，不追。</li>
        <li><strong>空頭年可能失效</strong>：回測的 {{ bt.from.slice(0, 4) }}～{{ bt.to.slice(0, 4) }} 整體偏多頭。</li>
        <li><strong>不是投資建議</strong>：這頁只是篩選結果。</li>
      </ul>
    </aside>

    <p v-if="mock" class="sg-mock" role="status">
      目前顯示範例資料（{{ day?.date }}），讀不到即時資料時才會這樣。
    </p>

    <!-- 一、當天名單 -->
    <section class="sg-section" aria-labelledby="sg-list-title">
      <h2 id="sg-list-title">當天符合條件的股票</h2>

      <div class="sg-toolbar">
        <div class="sg-field">
          <label for="sg-date">資料日期</label>
          <SurgeDatePicker input-id="sg-date" :dates="dates" v-model="date" @update:model-value="loadDay" />
        </div>
        <div class="sg-chips" role="group" aria-label="依條件篩選">
          <button
            v-for="f in filters" :key="f.id" type="button" class="sg-chip"
            :aria-pressed="filter === f.id" @click="filter = f.id"
          >{{ f.label }} <span class="sg-chip-n">{{ f.n }}</span></button>
        </div>
      </div>

      <details class="sg-rules">
        <summary>三個條件是什麼？</summary>
        <dl>
          <template v-for="c in conditions" :key="c.id">
            <dt>{{ cmap[c.id].mark }} {{ c.name }}</dt>
            <dd v-html="richText(c.rule)"></dd>
          </template>
        </dl>
        <p>同一檔可能<strong>同時符合好幾個</strong>條件（符合②就一定也符合③）。</p>
      </details>

      <p v-if="dayLoading" class="sg-note" role="status">讀取中…</p>
      <p v-else-if="dayError" class="sg-error" role="alert">{{ dayError }}</p>
      <template v-else-if="day">
        <p class="sg-note">
          {{ day.date }} 共 {{ day.count }} 檔<template v-if="filter !== 'all'">，目前只看 {{ cmap[filter].mark }} {{ cmap[filter].name }}：{{ shownPicks.length }} 檔</template>。
          怎麼買、怎麼賣？<a href="#sg-exit-help">看規則</a>・數字怎麼來？<a href="#sg-basis">看基準</a>
        </p>
        <p v-if="!shownPicks.length" class="sg-note sg-box">這一天沒有符合條件的股票。</p>

        <div v-else>
          <div class="sg-focus" role="status">
            <p class="sg-focus-main">
              <template v-for="(g, k) in groups" :key="g.id"><template v-if="k">、</template><span :class="`sg-fc v-${g.id}`">{{ g.label }} <strong class="sg-num">{{ g.picks.length }}</strong> 檔</span></template>
            </p>
            <ul class="sg-focus-sub">
              <li><strong>結論怎麼來</strong>：照過去兩年同類股票的成績分組，條件見下方<a href="#sg-howto-title">怎麼判斷</a>。</li>
              <li><strong>沒有一組適合放空</strong>：連「別追」那組，之後 10～20 天平均都還是漲。</li>
            </ul>
          </div>

          <section class="sg-howto" aria-labelledby="sg-howto-title">
            <h3 id="sg-howto-title">怎麼判斷「可以追」還是「別追」</h3>
            <ul class="sg-howto-intro">
              <li><strong>怎麼看</strong>：先看股票符合哪個條件（①②③），再照下表給結論。</li>
              <li><strong>表裡的數字</strong>：<strong>過去的推算，不是保證</strong>；怎麼算的見下方<a href="#sg-basis">數字的基準</a>。</li>
            </ul>
            <div class="sg-scroll" tabindex="0" role="region" aria-label="判斷條件表">
              <table class="sg-table">
                <thead>
                  <tr><th scope="col">結論</th><th scope="col">判斷條件</th><th scope="col">過去次數</th><th scope="col">賺的比例</th><th scope="col">平均</th><th scope="col">中位數</th><th v-for="y in years" :key="y" scope="col">{{ y }} 平均</th></tr>
                </thead>
                <tbody>
                  <tr v-for="l in V.levels" :key="l.id" :class="`v-${l.id}`">
                    <th scope="row"><span class="sg-verdict">{{ l.label }}</span></th>
                    <td class="sg-wrap" v-html="richText(l.rule)"></td>
                    <td class="sg-num">{{ l.n.toLocaleString('en-US') }}</td>
                    <td class="sg-num"><strong>{{ l.exitWinRate }}%</strong></td>
                    <td class="sg-num" :class="tone(l.exitAvg)">{{ fmtPct(l.exitAvg, 1) }}</td>
                    <td class="sg-num" :class="tone(l.exitMedian)">{{ fmtPct(l.exitMedian, 1) }}</td>
                    <td v-for="y in years" :key="y" class="sg-num" :class="tone(l.byYear?.[y])">{{ fmtPct(l.byYear?.[y], 1) }}</td>
                  </tr>
                  <tr class="is-ref"><th scope="row">對照</th><td class="sg-wrap">不挑條件、隨便買成交量夠大的股票</td><td class="sg-num">{{ baseline.n.toLocaleString('en-US') }}</td><td class="sg-num">{{ baseline.exitWinRate }}%</td><td class="sg-num" :class="tone(baseline.exitAvg)">{{ fmtPct(baseline.exitAvg, 1) }}</td><td class="sg-num" :class="tone(baseline.exitMedian)">{{ fmtPct(baseline.exitMedian, 1) }}</td><td v-for="y in years" :key="y" class="sg-num" :class="tone(baseline.byYear?.[y])">{{ fmtPct(baseline.byYear?.[y], 1) }}</td></tr>
                </tbody>
              </table>
            </div>
            <div id="sg-exit-help" class="sg-exit-help">
              <h4>怎麼買、怎麼賣（所有數字都照這個算）</h4>
              <ul>
                <li><strong>怎麼買</strong>：訊號<strong>隔天收盤</strong>買。隔天收盤<strong>鎖漲停買不到就放棄</strong>，不追。</li>
                <li><strong>怎麼賣</strong>：買進後<strong>第 {{ cfg.exit.holdDays }} 個交易日收盤</strong>賣。</li>
                <li><strong>停損</strong>：期間任何一天<strong>收盤比買進價跌 {{ cfg.exit.stopPct }}% 以上</strong>，當天收盤賣。</li>
                <li><strong>為什麼這樣</strong>：測過的賣法裡，這是<strong>賺錢機率高、最慘情況又有限</strong>的組合。</li>
                <li><strong>離 10 日線 X%</strong>：股價<strong>漲離 10 日均線多遠</strong>，只用來分組，<strong>不是賣出價</strong>。</li>
              </ul>
            </div>
            <div id="sg-basis" class="sg-basis">
              <h4>數字的基準（都是過去資料的推算，不是保證）</h4>
              <ul>
                <li><strong>期間</strong>：{{ bt.from }}～{{ bt.to }}，每天收盤後的名單。最後一天要等滿 20 個交易日才算進來。</li>
                <li><strong>怎麼算一次</strong>：上表（結論）是<strong>每天名單上每一檔各算一次</strong>；下面「三個條件單獨看」是同一檔同一條件 10 天內只算第一次。</li>
                <li><strong>買賣規則</strong>：見上面<a href="#sg-exit-help">怎麼買、怎麼賣</a>。用<strong>收盤價</strong>算，股價有還原除權息。</li>
                <li><strong>成本</strong>：每次扣 <strong>{{ cfg.exit.costPct }}%</strong>（手續費加證交稅的估計）。</li>
                <li><strong>買不到的</strong>：隔天收盤鎖漲停的<strong>不算</strong>（約占 {{ bt.lockedPct }}%），因為實際上買不進去。</li>
                <li><strong>對照</strong>：同期間、成交量夠大（20 日均量 {{ Math.round(cfg.liquidity.minAvgVolume / 1000) }} 張以上）的所有股票，<strong>用同樣規則隨便買</strong>。條件要比對照好才算有用。</li>
              </ul>
              <p class="sg-basis-k"><strong>沒算進去、要自己打折的</strong></p>
              <ul>
                <li><strong>滑價</strong>：實際成交價可能比收盤價差。</li>
                <li><strong>停損跳空</strong>：收盤才判斷，跳空大跌會賠超過 {{ cfg.exit.stopPct }}%。</li>
                <li><strong>市場環境</strong>：這兩年整體偏多頭，空頭時可能變差。</li>
                <li><strong>界線是看同一份資料定的</strong>：15%、4 根這些數字前後調過都還成立，但仍可能<strong>偏樂觀</strong>。</li>
                <li><strong>上線後的真實成績</strong>：看下面「最近 {{ cfg.trackDays }} 天的訊號後來怎麼樣」。</li>
              </ul>
            </div>
            <ul>
              <li><strong>漲停根數</strong>：10 個交易日內（含今天）漲 {{ cfg.limitUp.minPct }}% 以上的天數。<strong>2～3 根最好</strong>，<strong>{{ V.skipMinLimitUps }} 根以上</strong>之後平均是賠的。</li>
              <li><strong>離 10 日線</strong>：強勢連板 <strong>{{ V.chaseMaxGapPct }}% 以內 → 可以追</strong>，<strong>超過 → 優勢小</strong>。</li>
              <li><strong>處置股 → 只加警示，不影響結論</strong>：用官方處置紀錄回測（{{ V.disposalNote.n }} 次、{{ V.disposalNote.stocks }} 檔），平均 {{ fmtPct(V.disposalNote.avg, 1) }}，<strong>看不出比一般股差</strong>；但中位數 {{ fmtPct(V.disposalNote.median, 1) }}、<strong>{{ V.disposalNote.stoppedPct }}% 會碰到停損</strong>（一般股 {{ V.disposalNote.otherStoppedPct }}%），而且分盤撮合下<strong>買不買得到、賣不賣得掉沒辦法驗證</strong>。樣本少，<strong>自己判斷</strong>。</li>
              <li><strong>沒有「放空」</strong>：三組之後平均都還在漲，放空會賠。</li>
              <li><strong>排序</strong>：同一組裡，離 10 日線近的在前。</li>
            </ul>
          </section>

          <section v-for="g in groups" :key="g.id" class="sg-group" :class="`v-${g.id}`" :aria-labelledby="`sg-g-${g.id}`">
            <component :is="g.id === 'skip' ? 'details' : 'div'" :open="g.id === 'skip' ? false : undefined">
              <component :is="g.id === 'skip' ? 'summary' : 'div'" class="sg-group-head">
                <h3 :id="`sg-g-${g.id}`"><span class="sg-verdict">{{ g.label }}</span> {{ g.picks.length }} 檔</h3>
                <p class="sg-group-rule"><span v-html="richText(g.level.rule)"></span><br>過去 <strong>{{ g.level.n.toLocaleString('en-US') }}</strong> 次・平均 <strong :class="tone(g.level.exitAvg)">{{ fmtPct(g.level.exitAvg, 1) }}</strong>・賺的比例 <strong>{{ g.level.exitWinRate }}%</strong>（過去推算）</p>
              </component>
              <p v-if="!g.picks.length" class="sg-note">今天沒有。</p>
              <div v-else class="sg-cards">
              <article v-for="p in g.picks" :key="p.code" class="sg-card" :class="[`v-${g.id}`, `risk-${gapInfo(p).level}`]">
                <header class="sg-card-head">
                  <span class="sg-verdict">{{ verdictOf(p, V).label }}</span>
                  <span class="sg-tier">{{ bestCondition(p, cmap)?.mark }} {{ bestCondition(p, cmap)?.name }}</span>
                  <a v-if="p.onNextday" class="sg-nd" :href="`/nextday.html#nd-card-${p.code}`">也在隔日沖清單 →</a>
                  <span v-for="f in marketFlags(p, day.date)" :key="f.kind" class="sg-flag" :class="`is-${f.kind}`" :title="f.text">{{ f.label }}</span>
                </header>
                <div class="sg-card-main">
                  <h4><a class="sg-name" :href="buildStockViewUrl(p.code)" :aria-label="`${p.code} ${p.name}，開 K 線圖`"><span class="sg-code">{{ p.code }}</span> {{ p.name }}<span class="sg-name-icon" aria-hidden="true">↗</span></a></h4>
                  <p class="sg-quote"><span class="sg-num sg-big">{{ fmtPrice(p.close) }}</span> <span class="sg-num" :class="tone(p.changePct)">{{ fmtPct(p.changePct) }}</span></p>
                </div>
                <p class="sg-why"><span class="sg-why-k">為什麼</span>{{ verdictOf(p, V).reason }}</p>
                <p class="sg-headline">{{ headline(p, cfg.inst.days) }}</p>
                <p v-if="p.disposal" class="sg-flag-note">⚠ {{ marketFlags(p, day.date)[0].text }}</p>
                <p class="sg-risk-line"><strong>{{ gapInfo(p).label }}</strong>　{{ gapInfo(p).text }}</p>
                <p class="sg-stop">{{ stopText(p, cfg.exit.stopPct) }}；第 {{ cfg.exit.holdDays }} 天收盤賣<a class="sg-help" href="#sg-exit-help" aria-label="買賣規則">?</a></p>
              </article>
              </div>
            </component>
          </section>
        </div>
      </template>
    </section>

    <!-- 二、回測成績 -->
    <section class="sg-section" aria-labelledby="sg-bt-title">
      <h2 id="sg-bt-title">這些條件過去的成績</h2>
      <p class="sg-note">
        三個條件<strong>單獨看</strong>的成績（同一檔同一條件 10 天內只算第一次）。買賣規則和基準見<a href="#sg-basis">數字的基準</a>。
      </p>
      <div class="sg-scroll" tabindex="0" role="region" aria-label="回測成績表，可左右捲動">
        <table class="sg-table">
          <thead>
            <tr>
              <th scope="col">條件</th>
              <th scope="col">次數</th>
              <th scope="col">20 天內曾漲 20%</th>
              <th scope="col">持有中平均最大跌幅</th>
              <th scope="col">賺的比例</th>
              <th scope="col">平均</th>
              <th scope="col">中位數</th>
              <th v-for="y in years" :key="y" scope="col">{{ y }} 平均</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in bt.rows" :key="r.id" :class="{ 'is-ref': r.id === 'baseline' }">
              <th scope="row">{{ r.id === 'baseline' ? r.name : `${cmap[r.id]?.mark} ${cmap[r.id]?.name}` }}</th>
              <td class="sg-num">{{ r.n.toLocaleString('en-US') }}</td>
              <td class="sg-num">{{ r.surgeRate.toFixed(1) }}%</td>
              <td class="sg-num is-down">{{ fmtPct(r.maxDrawdown, 1) }}</td>
              <td class="sg-num">{{ r.exitWinRate }}%</td>
              <td class="sg-num" :class="tone(r.exitAvg)">{{ fmtPct(r.exitAvg, 1) }}</td>
              <td class="sg-num" :class="tone(r.exitMedian)">{{ fmtPct(r.exitMedian, 1) }}</td>
              <td v-for="y in years" :key="y" class="sg-num" :class="tone(r.byYear?.[y])">{{ fmtPct(r.byYear?.[y], 1) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <dl class="sg-glossary">
        <dt>次數</dt><dd>出現幾次訊號（同一檔同一條件 <strong>10 天內只算一次</strong>）。</dd>
        <dt>20 天內曾漲 20%</dt><dd>20 天內<strong>最高曾漲 20% 以上</strong>的比例，也就是<strong>「飆股」的定義</strong>。</dd>
        <dt>持有中平均最大跌幅</dt><dd>買進到賣出之間<strong>最多曾跌多少</strong>的平均，<strong>越負越驚險</strong>。</dd>
        <dt>賺的比例</dt><dd>照規則買賣，<strong>有賺錢</strong>的次數占多少。<strong>最重要的一欄</strong>。</dd>
        <dt>平均</dt><dd>每次平均賺賠（已扣成本），會被少數大賺拉高。</dd>
        <dt>中位數</dt><dd>把每次結果排好、<strong>正中間那一次</strong>；比平均更接近「通常會怎樣」。</dd>
        <dt>對照</dt><dd><strong>隨便買</strong>的成績，用來比較條件有沒有用。</dd>
      </dl>
    </section>

    <!-- 三、最近追蹤 -->
    <section class="sg-section" aria-labelledby="sg-track-title">
      <h2 id="sg-track-title">最近 {{ cfg.trackDays }} 天的訊號後來怎麼樣</h2>
      <p v-if="trackError" class="sg-error" role="alert">{{ trackError }}</p>
      <template v-else-if="track">
        <p class="sg-note">
          {{ track.from }} ～ {{ track.to }} 出現的訊號（每檔每個條件只算第一次），<strong>照同樣的買賣規則</strong>，報酬已扣成本。
          <strong>次數少很容易受運氣影響</strong>，只當參考。
        </p>
        <div class="sg-sum">
          <div v-for="c in conditions" :key="c.id" class="sg-sum-card">
            <h3>{{ cmap[c.id].mark }} {{ c.name }}</h3>
            <dl>
              <div><dt>已賣出</dt><dd class="sg-num">{{ track.summary?.[c.id]?.exited ?? 0 }} 次</dd></div>
              <div><dt>買不到</dt><dd class="sg-num">{{ track.summary?.[c.id]?.missed ?? 0 }} 次</dd></div>
              <div><dt>平均</dt><dd class="sg-num" :class="tone(track.summary?.[c.id]?.avg)">{{ fmtPct(track.summary?.[c.id]?.avg) }}</dd></div>
              <div><dt>賺的比例</dt><dd class="sg-num">{{ track.summary?.[c.id]?.winRate == null ? '—' : `${Math.round(track.summary[c.id].winRate)}%` }}</dd></div>
            </dl>
          </div>
        </div>

        <div class="sg-toolbar">
          <div class="sg-chips" role="group" aria-label="追蹤清單依條件篩選">
            <button
              v-for="f in trackFilters" :key="f.id" type="button" class="sg-chip"
              :aria-pressed="trackFilter === f.id" @click="trackFilter = f.id; trackAll = false"
            >{{ f.label }} <span class="sg-chip-n">{{ f.n }}</span></button>
          </div>
        </div>

        <div class="sg-scroll sg-track-wrap" tabindex="0" role="region" aria-label="最近訊號追蹤表">
          <table class="sg-table sg-track">
            <thead>
              <tr>
                <th scope="col">訊號日</th>
                <th scope="col">股票</th>
                <th scope="col">條件</th>
                <th scope="col">狀態</th>
                <th scope="col">買進</th>
                <th scope="col">報酬</th>
                <th scope="col">最高曾漲</th>
                <th scope="col">天數</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in shownTrack" :key="`${r.date}-${r.code}`" :class="`st-${r.status}`">
                <td class="sg-num sg-t-date" data-label="訊號日">{{ r.date.slice(5) }}</td>
                <th scope="row" class="sg-t-stock"><a :href="buildStockViewUrl(r.code)">{{ r.code }} {{ r.name }}</a></th>
                <td class="sg-t-cond" data-label="條件">{{ r.conditions.map((id) => cmap[id]?.mark).join('') }}</td>
                <td class="sg-t-status"><span class="sg-status" :class="STATUS[r.status]?.cls">{{ STATUS[r.status]?.label ?? r.status }}</span></td>
                <td class="sg-num sg-t-after" data-label="買進">{{ r.entryPrice == null ? '—' : `${r.entryDate.slice(5)} ${fmtPrice(r.entryPrice)}` }}</td>
                <td class="sg-num sg-t-after" data-label="報酬" :class="tone(r.returnPct)">{{ trackReturnText(r) }}</td>
                <td class="sg-num sg-t-after" data-label="最高曾漲" :class="tone(r.maxPct)">{{ fmtPct(r.maxPct) }}</td>
                <td class="sg-num sg-t-after" data-label="天數">{{ r.status === 'waiting' ? '—' : r.days }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <button v-if="trackRows.length > TRACK_LIMIT" type="button" class="sg-more" @click="trackAll = !trackAll">
          {{ trackAll ? '收起' : `顯示全部 ${trackRows.length} 筆` }}
        </button>
        <p class="sg-note">「最高曾漲」是買進後到出場（或到今天）收盤最高曾經比買進價高多少。「持有中」的報酬是用最新收盤算的，還沒實現。</p>
      </template>
      <p v-else class="sg-note" role="status">讀取中…</p>
    </section>
  </main>
</template>

<script setup>
import SiteNav from '../components/SiteNav.vue';
import SurgeDatePicker from './components/SurgeDatePicker.vue';
import { computed, onMounted, ref } from 'vue';
import cfg from '../../config/surge.json';
import { buildStockViewUrl } from '../config.js';
import {
  STATUS, badgesOf, bestCondition, conditionMap, gapInfo, filterBy, fmtPct, fmtPrice, headline, marketFlags, richText, stopText, verdictOf, pickDate, tone, trackReturnText,
} from './lib/view.js';

const API = '/.netlify/functions/surge-data';
const TRACK_LIMIT = 40;

const conditions = cfg.conditions;
const cmap = conditionMap(conditions);
const bt = cfg.backtest;
const years = computed(() => [...new Set(bt.rows.flatMap((r) => Object.keys(r.byYear ?? {})))].sort());
const chaseLv = cfg.verdicts.levels.find((l) => l.id === 'chase');

const mock = ref(false);
const dates = ref([]);
const date = ref(null);
const day = ref(null);
const dayLoading = ref(true);
const dayError = ref('');
const track = ref(null);
const trackError = ref('');
const filter = ref('all');
const trackFilter = ref('all');
const trackAll = ref(false);
const dayCache = new Map();

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function useMock() {
  const [d, t] = await Promise.all([import('./mock/sample-day.json'), import('./mock/sample-track.json')]);
  mock.value = true;
  day.value = d.default;
  dates.value = [d.default.date];
  date.value = d.default.date;
  track.value = t.default;
  dayLoading.value = false;
}

async function loadDay(d) {
  if (!d) return;
  const url = new URL(window.location.href);
  url.searchParams.set('date', d);
  history.replaceState(null, '', url);
  if (dayCache.has(d)) { dayError.value = ''; day.value = dayCache.get(d); return; }
  dayLoading.value = true;
  dayError.value = '';
  try {
    const doc = await getJson(`${API}?date=${encodeURIComponent(d)}`);
    dayCache.set(d, doc);
    if (date.value === d) day.value = doc;
  } catch {
    dayError.value = `${d} 的名單暫時讀不到，請稍後再試或換一天。`;
    day.value = null;
  } finally {
    dayLoading.value = false;
  }
}

onMounted(async () => {
  let index;
  try {
    index = await getJson(API);
    if (!Array.isArray(index?.dates) || !index.dates.length) throw new Error('empty');
  } catch {
    await useMock();
    return;
  }
  dates.value = index.dates;
  date.value = pickDate(index.dates, new URLSearchParams(window.location.search).get('date'), index.latest);
  getJson(`${API}?type=track`)
    .then((t) => { track.value = t; })
    .catch(() => { trackError.value = '最近訊號的追蹤暫時讀不到（不代表沒有訊號）。'; });
  await loadDay(date.value);
});

const picks = computed(() => day.value?.picks ?? []);
const shownPicks = computed(() => filterBy(picks.value, filter.value));
const V = cfg.verdicts;
const baseline = bt.rows.find((r) => r.id === 'baseline');
const riskRank = { low: 0, mid: 1, high: 2, unknown: 3 };
const groups = computed(() => V.levels.map((level) => ({
  id: level.id,
  label: level.label,
  level,
  picks: shownPicks.value
    .filter((p) => verdictOf(p, V).id === level.id)
    .sort((a, b) => riskRank[gapInfo(a).level] - riskRank[gapInfo(b).level] || (b.volRatio ?? 0) - (a.volRatio ?? 0)),
})));
const filters = computed(() => [
  { id: 'all', label: '全部', n: picks.value.length },
  ...conditions.map((c) => ({ id: c.id, label: `${cmap[c.id].mark} ${c.name}`, n: day.value?.counts?.[c.id] ?? filterBy(picks.value, c.id).length })),
]);

const allTrack = computed(() => track.value?.rows ?? []);
const trackRows = computed(() => filterBy(allTrack.value, trackFilter.value));
const shownTrack = computed(() => (trackAll.value ? trackRows.value : trackRows.value.slice(0, TRACK_LIMIT)));
const trackFilters = computed(() => [
  { id: 'all', label: '全部', n: allTrack.value.length },
  ...conditions.map((c) => ({ id: c.id, label: `${cmap[c.id].mark} ${c.name}`, n: filterBy(allTrack.value, c.id).length })),
]);
</script>
