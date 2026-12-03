<script setup lang="ts">
/**
 * Reading over days (FEAT-09): today against the goal, the streak, four
 * weeks of minutes, and the books the time went to. All of it is counted in
 * this browser from time a book was open in front of the reader; nothing
 * leaves the device.
 */
import { computed } from 'vue'
import OverlayShell from './OverlayShell.vue'
import { useI18n } from '@/i18n'
import { durationWordsIn } from '@/i18n/bundles'
import { formatCount, formatDuration } from '@/lib/format'
import {
  GOAL_CHOICES,
  dayKey,
  finishedThisYear,
  goalProgress,
  lastDays,
  secondsInLast,
  streaks,
} from '@/lib/readingStats'
import { useLanguageStore } from '@/stores/language'
import { useLibraryStore } from '@/stores/library'
import { useStatsStore } from '@/stores/stats'

const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const language = useLanguageStore()
const library = useLibraryStore()
const stats = useStatsStore()
void stats.load()

const CHART_DAYS = 28
/** Taken once: a sheet left open past midnight keeps the day it was opened on. */
const today = dayKey(Date.now())

const days = computed(() => stats.allDays)
const words = computed(() => durationWordsIn(language.code))
const duration = (seconds: number): string => formatDuration(seconds, language.code, words.value)

const todaySeconds = computed(() => days.value[today] ?? 0)
const weekSeconds = computed(() => secondsInLast(days.value, today, 7))
const streak = computed(() => streaks(days.value, today))
const finished = computed(() => finishedThisYear(library.books, today))
const goal = computed(() => goalProgress(days.value, today, stats.dailyGoal))
const nothingYet = computed(() => Object.keys(days.value).length === 0)

/** The bars, scaled to the longest day or the goal, whichever is higher. */
const bars = computed(() => {
  const list = lastDays(days.value, today, CHART_DAYS)
  const top = Math.max(60, stats.dailyGoal * 60, ...list.map((bar) => bar.seconds))
  const label = new Intl.DateTimeFormat(language.code, { day: 'numeric', month: 'short' })
  return list.map((bar) => {
    const [y, m, d] = bar.day.split('-').map(Number) as [number, number, number]
    return {
      ...bar,
      height: bar.seconds / top,
      met: stats.dailyGoal > 0 && bar.seconds >= stats.dailyGoal * 60,
      title: `${label.format(new Date(y, m - 1, d))}: ${bar.seconds > 0 ? duration(bar.seconds) : '—'}`,
      today: bar.day === today,
    }
  })
})
const goalLine = computed(() => {
  if (stats.dailyGoal <= 0) return null
  const top = Math.max(60, stats.dailyGoal * 60, ...bars.value.map((bar) => bar.seconds))
  return (stats.dailyGoal * 60) / top
})

/** Where the time went: the five books read longest. */
const mostRead = computed(() =>
  library.books
    .map((book) => ({ book, seconds: stats.statsFor(book.id)?.readingSeconds ?? 0 }))
    .filter((entry) => entry.seconds >= 60)
    .sort((a, b) => b.seconds - a.seconds)
    .slice(0, 5),
)

function onGoal(event: Event): void {
  stats.setDailyGoal(Number((event.target as HTMLSelectElement).value))
}
</script>

<template>
  <OverlayShell :title="t('stats.title')" wide @close="emit('close')">
    <div class="stats" data-testid="stats">
      <dl class="tiles">
        <div class="tile" data-testid="stats-today">
          <dt>{{ t('stats.today') }}</dt>
          <dd>{{ todaySeconds > 0 ? duration(todaySeconds) : '—' }}</dd>
          <div
            v-if="goal !== null"
            class="goal-bar"
            role="progressbar"
            :aria-label="t('stats.goalProgress')"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="Math.round(goal * 100)"
            :data-met="goal >= 1"
          >
            <i :style="{ inlineSize: `${goal * 100}%` }"></i>
          </div>
        </div>
        <div class="tile" data-testid="stats-week">
          <dt>{{ t('stats.week') }}</dt>
          <dd>{{ weekSeconds > 0 ? duration(weekSeconds) : '—' }}</dd>
        </div>
        <div class="tile" data-testid="stats-streak">
          <dt>{{ t('stats.streak') }}</dt>
          <dd>{{ formatCount(streak.current, language.code) }}</dd>
          <small>{{ t('stats.longest', { n: formatCount(streak.longest, language.code) }) }}</small>
        </div>
        <div class="tile" data-testid="stats-finished">
          <dt>{{ t('stats.finished') }}</dt>
          <dd>{{ formatCount(finished, language.code) }}</dd>
        </div>
      </dl>

      <p v-if="nothingYet" class="empty" data-testid="stats-empty">{{ t('stats.empty') }}</p>
      <figure v-else class="chart">
        <figcaption>{{ t('stats.chart') }}</figcaption>
        <div class="bars" data-testid="stats-chart">
          <span
            v-if="goalLine !== null"
            class="goal-line"
            :style="{ insetBlockEnd: `${goalLine * 100}%` }"
            aria-hidden="true"
          ></span>
          <span
            v-for="bar in bars"
            :key="bar.day"
            class="bar"
            :class="{ today: bar.today, met: bar.met }"
            :title="bar.title"
            :aria-label="bar.title"
            role="img"
          >
            <i
              :style="{ blockSize: `${Math.max(bar.seconds > 0 ? 3 : 0, bar.height * 100)}%` }"
            ></i>
          </span>
        </div>
      </figure>

      <label class="goal">
        <span>{{ t('stats.goal') }}</span>
        <select data-testid="stats-goal" :value="stats.dailyGoal" @change="onGoal">
          <option v-for="minutes in GOAL_CHOICES" :key="minutes" :value="minutes">
            {{
              minutes === 0
                ? t('stats.goalNone')
                : t('stats.goalMinutes', { n: formatCount(minutes, language.code) })
            }}
          </option>
        </select>
      </label>

      <section v-if="mostRead.length > 0" class="most">
        <h3>{{ t('stats.mostRead') }}</h3>
        <ol>
          <li v-for="entry in mostRead" :key="entry.book.id">
            <span class="title">{{ entry.book.title }}</span>
            <span class="time">{{ duration(entry.seconds) }}</span>
          </li>
        </ol>
      </section>

      <p class="fine">{{ t('stats.fine') }}</p>
    </div>
  </OverlayShell>
</template>

<style scoped>
.tiles {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.6rem;
  margin: 0 0 1.2rem;
}
.tile {
  border: 1px solid var(--hair-soft);
  border-radius: 4px;
  padding: 0.6rem 0.75rem;
  min-width: 0;
}
dt,
figcaption,
.goal span,
.most h3 {
  font-family: var(--font-mono);
  font-size: 0.58rem;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  color: var(--text-faint);
}
dd {
  margin: 0.3rem 0 0;
  font-family: var(--font-serif);
  font-size: 1.5rem;
  color: var(--text);
}
.tile small {
  font-family: var(--font-mono);
  font-size: 0.55rem;
  color: var(--text-faint);
}
.goal-bar {
  margin-top: 0.4rem;
  block-size: 3px;
  background: var(--hair-soft);
}
.goal-bar i {
  display: block;
  block-size: 100%;
  background: var(--gold-mid);
}
.goal-bar[data-met='true'] i {
  background: var(--gold);
}
.chart {
  margin: 0 0 1rem;
}
.bars {
  position: relative;
  display: grid;
  grid-template-columns: repeat(28, 1fr);
  align-items: end;
  gap: 3px;
  block-size: 7rem;
  margin-top: 0.5rem;
  border-bottom: 1px solid var(--hair-soft);
}
.bar {
  block-size: 100%;
  display: flex;
  align-items: flex-end;
}
.bar i {
  display: block;
  inline-size: 100%;
  background: var(--gold-deep);
  border-radius: 2px 2px 0 0;
}
.bar.met i {
  background: var(--gold-mid);
}
.bar.today i {
  background: var(--gold);
}
.goal-line {
  position: absolute;
  inset-inline: 0;
  border-top: 1px dashed var(--gold-mid);
  pointer-events: none;
}
.empty {
  color: var(--text-dim);
}
.goal {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 1rem;
}
.most ol {
  list-style: none;
  margin: 0.4rem 0 1rem;
  padding: 0;
}
.most li {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.35rem 0;
  border-bottom: 1px solid var(--hair-soft);
}
.most .title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.most .time {
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: var(--text-faint);
  white-space: nowrap;
}
.fine {
  font-size: 0.8rem;
  color: var(--text-faint);
}
@media (max-width: 46rem) {
  .tiles {
    grid-template-columns: repeat(2, 1fr);
  }
  .bars {
    gap: 2px;
  }
}
</style>
