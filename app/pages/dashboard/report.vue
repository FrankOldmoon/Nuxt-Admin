<script setup lang="ts">
/**
 * IGClass usage report — `/dashboard/report`.
 *
 * Admin-only view of platform-wide, per-course and per-user learning data:
 * answer attempts, accuracy, reading activity, mistakes, favorites and EXP.
 * Backend: /api/igclass/admin/report, /report/course and /report/user.
 */
import type { EChartsOption } from 'echarts'

definePageMeta({ middleware: ['admin', 'admin-only'], layout: 'dashboard', keepalive: true })
useSeoMeta({ title: 'IGClass Report · Dashboard' })

interface ReportOverview {
  totalUsers: number
  newUsers: number
  activeUsers: number
  totalSubjects: number
  totalQuestions: number
  totalCards: number
  totalDocs: number
  attempts: number
  correct: number
  accuracy: number | null
  avgScore: number | null
  timeMs: number
  completedItems: number
  trackedItems: number
  mistakesTotal: number
  mistakesOpen: number
  favorites: number
  totalExp: number
  quizzes: number
  quizUsers: number
  readingEvents: number
  readingUsers: number
  readingSections: number
}

interface TrendPoint {
  date: string
  attempts: number
  activeUsers: number
  correct: number
  readingEvents: number
  newUsers: number
}

interface CourseRow {
  subjectId: number
  slug: string
  title: string
  hidden: boolean
  questionCount: number
  cardCount: number
  docId: number | null
  docTitle: string | null
  docSectionCount: number
  attempts: number
  activeUsers: number
  correct: number
  accuracy: number | null
  avgScore: number | null
  timeMs: number
  completedItems: number
  mistakesTotal: number
  mistakesOpen: number
  favorites: number
  docReadEvents: number
  docReaders: number
  docSectionsRead: number
  quizzes: number
  quizUsers: number
  quizAvgScore: number | null
  lastActiveAt: string | null
}

interface UserRow {
  userId: number
  username: string
  name: string
  email: string
  role: string
  isActive: boolean
  createdAt: string | null
  exp: number
  attempts: number
  correct: number
  accuracy: number | null
  avgScore: number | null
  timeMs: number
  completedItems: number
  mistakesTotal: number
  mistakesOpen: number
  favorites: number
  docReadEvents: number
  docReadDocs: number
  docSectionsRead: number
  quizzes: number
  quizSeconds: number
  lastActiveAt: string | null
}

interface AttemptRow {
  id: string
  createdAt: string
  correct: boolean
  rate: number
  durationMs: number | null
  part?: string | null
  userId?: number
  username?: string
  name?: string
  itemId: number | null
  code: string
  title: string
  type: string
  subjectId?: number | null
  subjectSlug?: string
  subjectTitle?: string
}

interface MainReport {
  generatedAt: string
  range: { days: number, since: string | null, trendDays: number }
  overview: ReportOverview
  trend: TrendPoint[]
  courses: CourseRow[]
  users: UserRow[]
  recentAttempts: AttemptRow[]
}

interface CourseDetailUser {
  userId: number
  username: string
  name: string
  email: string
  role: string
  attempts: number
  correct: number
  accuracy: number | null
  avgScore: number | null
  timeMs: number
  completedItems: number
  mistakesTotal: number
  mistakesOpen: number
  favorites: number
  docReadEvents: number
  docSectionsRead: number
  lastActiveAt: string | null
}

interface CourseDetail {
  generatedAt: string
  summary: CourseRow & { quizAvgScore: number | null }
  users: CourseDetailUser[]
  questions: Array<{
    itemId: number
    code: string
    title: string
    type: string
    point: number
    attempts: number
    users: number
    correct: number
    accuracy: number | null
    avgScore: number | null
    lastAt: string | null
  }>
  recentAttempts: AttemptRow[]
  readingSections: Array<{
    sectionId: number
    title: string
    events: number
    users: number
    lastAt: string | null
  }>
}

interface UserDetail {
  generatedAt: string
  user: {
    userId: number
    username: string
    name: string
    email: string
    role: string
    isActive: boolean
    createdAt: string | null
    lastLoginAt: string | null
    exp: number
  }
  summary: {
    attempts: number
    correct: number
    accuracy: number | null
    avgScore: number | null
    timeMs: number
    completedItems: number
    trackedItems: number
    mistakesTotal: number
    mistakesOpen: number
    favorites: number
    readingEvents: number
    readingDocs: number
    readingSections: number
    quizzes: number
    quizSeconds: number
    lastActiveAt: string | null
  }
  courses: Array<{
    subjectId: number
    slug: string
    title: string
    hidden: boolean
    attempts: number
    correct: number
    accuracy: number | null
    avgScore: number | null
    timeMs: number
    completedItems: number
    mistakesTotal: number
    mistakesOpen: number
    favorites: number
    docReadEvents: number
    docSectionsRead: number
    quizzes: number
    quizSeconds: number
    quizAvgScore: number | null
    lastActiveAt: string | null
  }>
  recentAttempts: AttemptRow[]
  mistakes: Array<{
    id: string
    wrongCount: number
    resolved: boolean
    lastWrongAt: string | null
    itemId: number | null
    code: string
    title: string
    type: string
    subjectSlug: string
    subjectTitle: string
  }>
  favorites: Array<{
    id: string
    createdAt: string | null
    itemId: number | null
    code: string
    title: string
    type: string
    subjectSlug: string
    subjectTitle: string
  }>
  reading: Array<{
    docId: number
    docTitle: string
    subjectId: number | null
    subjectSlug: string
    subjectTitle: string
    sectionsRead: number
    events: number
    lastAt: string | null
  }>
  expLog: Array<{
    createdAt: string | null
    exp: number
    correct: boolean
    itemId: number | null
    code: string
    title: string
    subjectSlug: string
    subjectTitle: string
  }>
}

// ---------------------------------------------------------------------------
// Data loading
// ---------------------------------------------------------------------------
const days = ref(0)
const refreshing = ref(false)

const { data, pending, error, refresh } = await useAsyncData(
  'dashboard:igclass-report',
  () => cGet<MainReport>('/api/igclass/admin/report', { days: days.value }),
  { watch: [days] }
)

async function reload() {
  refreshing.value = true
  try {
    await refresh()
  } finally {
    refreshing.value = false
  }
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------
const numberFmt = new Intl.NumberFormat('en-US')
const dateFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false
})

function fmtNum(value: number | null | undefined): string {
  return numberFmt.format(Number(value ?? 0))
}

function fmtPct(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  const n = Number(value)
  return `${Number.isInteger(n) ? n : n.toFixed(1)}%`
}

function fmtDurationMs(value: number | null | undefined): string {
  const ms = Number(value ?? 0)
  if (!ms) return '—'
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

function fmtSeconds(value: number | null | undefined): string {
  const seconds = Number(value ?? 0)
  if (!seconds) return '—'
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  return minutes < 60 ? `${minutes}m ${seconds % 60}s` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

function fmtDate(value: string | null | undefined): string {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  return dateFmt.format(d)
}

function scoreClass(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'text-muted'
  if (value >= 80) return 'text-emerald-600 dark:text-emerald-400'
  if (value >= 50) return 'text-amber-600 dark:text-amber-400'
  return 'text-red-600 dark:text-red-400'
}

function roleColor(role: string): 'primary' | 'neutral' | 'info' {
  if (role === 'admin') return 'primary'
  if (role === 'course_teacher' || role === 'course_editor' || role === 'author') return 'info'
  return 'neutral'
}

const rangeLabel = computed(() => (days.value === 0 ? 'all time' : `last ${days.value} days`))

// ---------------------------------------------------------------------------
// Overview cards / charts
// ---------------------------------------------------------------------------
const statCards = computed(() => {
  const o = data.value?.overview
  if (!o) return []
  return [
    { label: 'Total users', value: fmtNum(o.totalUsers), sub: `${fmtNum(o.newUsers)} new · ${rangeLabel.value}`, icon: 'i-lucide-users' },
    { label: 'Active users', value: fmtNum(o.activeUsers), sub: `${fmtNum(o.readingUsers)} reading users`, icon: 'i-lucide-activity' },
    { label: 'Answer attempts', value: fmtNum(o.attempts), sub: `${fmtNum(o.correct)} correct · ${fmtPct(o.accuracy)}`, icon: 'i-lucide-list-checks' },
    { label: 'Average score', value: fmtPct(o.avgScore), sub: `${fmtNum(o.mistakesOpen)} open mistakes / ${fmtNum(o.mistakesTotal)}`, icon: 'i-lucide-target' },
    { label: 'Learning time', value: fmtDurationMs(o.timeMs), sub: `${fmtNum(o.quizzes)} quiz papers`, icon: 'i-lucide-clock' },
    { label: 'Reading activity', value: fmtNum(o.readingSections), sub: `${fmtNum(o.readingEvents)} events · ${fmtNum(o.readingUsers)} readers`, icon: 'i-lucide-book-open' },
    { label: 'Completed items', value: `${fmtNum(o.completedItems)} / ${fmtNum(o.trackedItems)}`, sub: `${fmtNum(o.totalExp)} EXP · ${fmtNum(o.favorites)} favorites`, icon: 'i-lucide-circle-check-big' },
    { label: 'Content scale', value: fmtNum(o.totalQuestions), sub: `${fmtNum(o.totalSubjects)} courses · ${fmtNum(o.totalCards)} cards · ${fmtNum(o.totalDocs)} docs`, icon: 'i-lucide-library' }
  ]
})

const trendOption = computed<EChartsOption>(() => {
  const rows = data.value?.trend ?? []
  return {
    tooltip: { trigger: 'axis' },
    legend: { data: ['Attempts', 'Active users', 'Reading events', 'New users'], bottom: 0, type: 'scroll' },
    grid: { left: 48, right: 48, top: 24, bottom: 58 },
    xAxis: { type: 'category', data: rows.map(r => r.date.slice(5)), axisLabel: { fontSize: 10 } },
    yAxis: [
      { type: 'value', name: 'Events', minInterval: 1 },
      { type: 'value', name: 'Users', minInterval: 1 }
    ],
    series: [
      { name: 'Attempts', type: 'bar', barMaxWidth: 18, data: rows.map(r => r.attempts), itemStyle: { color: '#3b82f6', borderRadius: [3, 3, 0, 0] } },
      { name: 'Active users', type: 'line', yAxisIndex: 1, smooth: true, symbolSize: 5, data: rows.map(r => r.activeUsers), lineStyle: { width: 2, color: '#10b981' }, itemStyle: { color: '#10b981' } },
      { name: 'Reading events', type: 'line', smooth: true, symbolSize: 5, data: rows.map(r => r.readingEvents), lineStyle: { width: 2, color: '#8b5cf6' }, itemStyle: { color: '#8b5cf6' } },
      { name: 'New users', type: 'bar', yAxisIndex: 1, barMaxWidth: 12, data: rows.map(r => r.newUsers), itemStyle: { color: '#f59e0b', borderRadius: [3, 3, 0, 0] } }
    ]
  }
})

const topCoursesByAttempts = computed(() =>
  [...(data.value?.courses ?? [])].filter(c => c.attempts > 0).sort((a, b) => b.attempts - a.attempts).slice(0, 12)
)

const courseOption = computed<EChartsOption>(() => {
  const rows = [...topCoursesByAttempts.value].reverse()
  const labels = rows.map((c) => {
    const label = c.title || c.slug
    return label.length > 24 ? `${label.slice(0, 23)}…` : label
  })
  return {
    tooltip: { trigger: 'axis' },
    grid: { left: 170, right: 36, top: 10, bottom: 24 },
    xAxis: { type: 'value', minInterval: 1 },
    yAxis: { type: 'category', data: labels, axisLabel: { fontSize: 11 } },
    series: [{
      type: 'bar',
      data: rows.map(c => c.attempts),
      itemStyle: { color: '#38bdf8', borderRadius: [0, 4, 4, 0] },
      label: { show: true, position: 'right', fontSize: 11 }
    }]
  }
})

// ---------------------------------------------------------------------------
// Tabs / filters
// ---------------------------------------------------------------------------
type MainTab = 'courses' | 'users' | 'recent'
const activeTab = ref<MainTab>('courses')
const courseSearch = ref('')
const onlyUsedCourses = ref(false)
const userSearch = ref('')
const onlyActiveUsers = ref(false)

const mainTabs = computed(() => [
  { key: 'courses' as const, label: `Courses (${data.value?.courses.length ?? 0})`, icon: 'i-lucide-book-open' },
  { key: 'users' as const, label: `Users (${data.value?.users.length ?? 0})`, icon: 'i-lucide-users' },
  { key: 'recent' as const, label: `Recent attempts (${data.value?.recentAttempts.length ?? 0})`, icon: 'i-lucide-list-checks' }
])

const filteredCourses = computed(() => {
  const kw = courseSearch.value.trim().toLowerCase()
  return [...(data.value?.courses ?? [])]
    .filter((c) => {
      if (onlyUsedCourses.value && c.attempts === 0 && c.docReadEvents === 0) return false
      if (!kw) return true
      return `${c.title} ${c.slug}`.toLowerCase().includes(kw)
    })
    .sort((a, b) => (b.attempts - a.attempts) || (b.questionCount - a.questionCount) || a.title.localeCompare(b.title))
})

const filteredUsers = computed(() => {
  const kw = userSearch.value.trim().toLowerCase()
  return [...(data.value?.users ?? [])].filter((u) => {
    if (onlyActiveUsers.value && u.lastActiveAt === null) return false
    if (!kw) return true
    return `${u.username} ${u.name} ${u.email} ${u.role}`.toLowerCase().includes(kw)
  })
})

// ---------------------------------------------------------------------------
// Course / user detail modals
// ---------------------------------------------------------------------------
const courseOpen = ref(false)
const courseLoading = ref(false)
const courseError = ref('')
const courseDetail = ref<CourseDetail | null>(null)

async function openCourse(row: CourseRow) {
  courseOpen.value = true
  courseDetail.value = null
  courseError.value = ''
  courseLoading.value = true
  try {
    courseDetail.value = await cGet<CourseDetail>('/api/igclass/admin/report/course', {
      subjectId: row.subjectId,
      days: days.value
    })
  } catch (e) {
    courseError.value = extractErrorMessage(e, 'Failed to load course detail')
  } finally {
    courseLoading.value = false
  }
}

type UserDetailTab = 'courses' | 'attempts' | 'mistakes' | 'reading' | 'exp'
const userOpen = ref(false)
const userLoading = ref(false)
const userError = ref('')
const userDetail = ref<UserDetail | null>(null)
const userDetailTab = ref<UserDetailTab>('courses')

const userDetailTabs: Array<{ key: UserDetailTab, label: string }> = [
  { key: 'courses', label: 'Courses' },
  { key: 'attempts', label: 'Attempts' },
  { key: 'mistakes', label: 'Mistakes' },
  { key: 'reading', label: 'Reading' },
  { key: 'exp', label: 'EXP log' }
]

async function openUser(row: UserRow) {
  userOpen.value = true
  userDetail.value = null
  userError.value = ''
  userDetailTab.value = 'courses'
  userLoading.value = true
  try {
    userDetail.value = await cGet<UserDetail>('/api/igclass/admin/report/user', {
      userId: row.userId,
      days: days.value
    })
  } catch (e) {
    userError.value = extractErrorMessage(e, 'Failed to load user detail')
  } finally {
    userLoading.value = false
  }
}

watch(days, () => {
  courseOpen.value = false
  userOpen.value = false
})
</script>

<template>
  <div class="space-y-6 p-4 md:p-6">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold">
          IGClass Report
        </h1>
        <p class="text-sm text-muted">
          Platform usage, per-course activity and per-user learning records.
          <span v-if="data">Generated {{ fmtDate(data.generatedAt) }} (Asia/Shanghai)</span>
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <label class="flex items-center gap-2 text-sm text-muted">
          Range
          <select
            v-model.number="days"
            class="rounded-lg border border-default bg-default px-2.5 py-1.5 text-sm text-default outline-none focus:ring-2 focus:ring-primary/40"
          >
            <option :value="0">All time</option>
            <option :value="7">Last 7 days</option>
            <option :value="30">Last 30 days</option>
            <option :value="90">Last 90 days</option>
          </select>
        </label>
        <UButton
          size="sm"
          variant="subtle"
          icon="i-lucide-refresh-cw"
          :loading="refreshing || pending"
          @click="reload"
        >
          Refresh
        </UButton>
      </div>
    </header>

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      title="Failed to load report"
      :description="extractErrorMessage(error, 'Unknown error')"
    />

    <div v-if="pending && !data" class="py-16 text-center text-muted">
      Loading report…
    </div>

    <template v-else-if="data">
      <!-- Overview cards -->
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <UCard v-for="card in statCards" :key="card.label">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="text-xs font-medium text-muted">
                {{ card.label }}
              </div>
              <div class="mt-1 truncate text-2xl font-semibold text-highlighted">
                {{ card.value }}
              </div>
              <div class="mt-1 text-xs text-dimmed">
                {{ card.sub }}
              </div>
            </div>
            <UIcon :name="card.icon" class="h-5 w-5 shrink-0 text-primary" />
          </div>
        </UCard>
      </div>

      <!-- Trend + course chart -->
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <UCard>
          <template #header>
            <div class="flex items-center gap-2">
              <UIcon name="i-lucide-activity" class="h-5 w-5 text-primary" />
              <span class="font-medium">Daily activity · last {{ data.range.trendDays }} days</span>
            </div>
          </template>
          <BaseEchart :option="trendOption" height="300px" />
        </UCard>
        <UCard>
          <template #header>
            <div class="flex items-center gap-2">
              <UIcon name="i-lucide-bar-chart-3" class="h-5 w-5 text-primary" />
              <span class="font-medium">Most active courses ({{ rangeLabel }})</span>
            </div>
          </template>
          <BaseEchart v-if="topCoursesByAttempts.length" :option="courseOption" height="300px" />
          <div v-else class="flex h-[300px] items-center justify-center text-sm text-muted">
            No answer attempts in this range.
          </div>
        </UCard>
      </div>

      <!-- Tabs -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-1 rounded-lg border border-default bg-elevated/50 p-1">
          <button
            v-for="tab in mainTabs"
            :key="tab.key"
            type="button"
            class="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors"
            :class="activeTab === tab.key ? 'bg-default text-primary shadow-sm' : 'text-muted hover:text-default'"
            @click="activeTab = tab.key"
          >
            <UIcon :name="tab.icon" class="h-4 w-4" />
            {{ tab.label }}
          </button>
        </div>
        <div v-if="activeTab === 'courses'" class="flex flex-wrap items-center gap-3">
          <label class="flex items-center gap-1.5 text-xs text-muted">
            <input v-model="onlyUsedCourses" type="checkbox" class="accent-primary">
            Only with activity
          </label>
          <UInput v-model="courseSearch" icon="i-lucide-search" placeholder="Search courses…" size="sm" class="w-60" />
        </div>
        <div v-else-if="activeTab === 'users'" class="flex flex-wrap items-center gap-3">
          <label class="flex items-center gap-1.5 text-xs text-muted">
            <input v-model="onlyActiveUsers" type="checkbox" class="accent-primary">
            Only with activity
          </label>
          <UInput v-model="userSearch" icon="i-lucide-search" placeholder="Search users…" size="sm" class="w-60" />
        </div>
      </div>

      <!-- Courses table -->
      <UCard v-if="activeTab === 'courses'" :ui="{ body: 'p-0' }">
        <div class="overflow-x-auto">
          <table class="w-full min-w-[1040px] text-sm">
            <thead class="bg-elevated/60 text-left text-xs uppercase text-muted">
              <tr>
                <th class="px-4 py-3 font-semibold">Course</th>
                <th class="px-3 py-3 font-semibold">Content</th>
                <th class="px-3 py-3 font-semibold text-right">Attempts</th>
                <th class="px-3 py-3 font-semibold text-right">Learners</th>
                <th class="px-3 py-3 font-semibold text-right">Accuracy</th>
                <th class="px-3 py-3 font-semibold text-right">Avg score</th>
                <th class="px-3 py-3 font-semibold text-right">Reading</th>
                <th class="px-3 py-3 font-semibold text-right">Completed</th>
                <th class="px-3 py-3 font-semibold text-right">Mistakes</th>
                <th class="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="c in filteredCourses"
                :key="c.subjectId"
                class="border-t border-default align-top hover:bg-elevated/40"
              >
                <td class="max-w-[260px] px-4 py-3">
                  <div class="flex items-center gap-2">
                    <span class="font-medium text-highlighted">{{ c.title }}</span>
                    <UBadge v-if="c.hidden" color="neutral" variant="subtle" size="xs">hidden</UBadge>
                  </div>
                  <div class="mt-0.5 text-xs text-dimmed">{{ c.slug }}</div>
                </td>
                <td class="px-3 py-3 text-xs text-muted">
                  <div>{{ fmtNum(c.questionCount) }} questions · {{ fmtNum(c.cardCount) }} cards</div>
                  <div v-if="c.docId" class="text-dimmed">{{ fmtNum(c.docSectionCount) }} doc sections</div>
                </td>
                <td class="px-3 py-3 text-right tabular-nums">{{ fmtNum(c.attempts) }}</td>
                <td class="px-3 py-3 text-right tabular-nums">{{ fmtNum(c.activeUsers) }}</td>
                <td class="px-3 py-3 text-right tabular-nums" :class="scoreClass(c.accuracy)">{{ fmtPct(c.accuracy) }}</td>
                <td class="px-3 py-3 text-right tabular-nums" :class="scoreClass(c.avgScore)">{{ fmtPct(c.avgScore) }}</td>
                <td class="px-3 py-3 text-right tabular-nums">
                  {{ fmtNum(c.docSectionsRead) }} sections
                  <div class="text-xs text-dimmed">{{ fmtNum(c.docReaders) }} readers</div>
                </td>
                <td class="px-3 py-3 text-right tabular-nums">{{ fmtNum(c.completedItems) }}</td>
                <td class="px-3 py-3 text-right tabular-nums">
                  {{ fmtNum(c.mistakesOpen) }} / {{ fmtNum(c.mistakesTotal) }}
                </td>
                <td class="px-4 py-3 text-right">
                  <UButton size="xs" variant="soft" @click="openCourse(c)">Details</UButton>
                </td>
              </tr>
              <tr v-if="!filteredCourses.length">
                <td colspan="10" class="px-4 py-10 text-center text-sm text-muted">No courses match the filter.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </UCard>

      <!-- Users table -->
      <UCard v-else-if="activeTab === 'users'" :ui="{ body: 'p-0' }">
        <div class="overflow-x-auto">
          <table class="w-full min-w-[1040px] text-sm">
            <thead class="bg-elevated/60 text-left text-xs uppercase text-muted">
              <tr>
                <th class="px-4 py-3 font-semibold">User</th>
                <th class="px-3 py-3 font-semibold">Role</th>
                <th class="px-3 py-3 font-semibold text-right">Exp</th>
                <th class="px-3 py-3 font-semibold text-right">Attempts</th>
                <th class="px-3 py-3 font-semibold text-right">Accuracy</th>
                <th class="px-3 py-3 font-semibold text-right">Completed</th>
                <th class="px-3 py-3 font-semibold text-right">Mistakes</th>
                <th class="px-3 py-3 font-semibold text-right">Reading</th>
                <th class="px-3 py-3 font-semibold text-right">Last active</th>
                <th class="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="u in filteredUsers"
                :key="u.userId"
                class="border-t border-default align-top hover:bg-elevated/40"
              >
                <td class="max-w-[260px] px-4 py-3">
                  <div class="flex items-center gap-2">
                    <span class="font-medium text-highlighted">{{ u.name }}</span>
                    <UBadge v-if="!u.isActive" color="error" variant="subtle" size="xs">disabled</UBadge>
                  </div>
                  <div class="mt-0.5 text-xs text-muted">{{ u.username }} · {{ u.email }}</div>
                </td>
                <td class="px-3 py-3">
                  <UBadge :color="roleColor(u.role)" variant="subtle" size="xs">{{ u.role }}</UBadge>
                </td>
                <td class="px-3 py-3 text-right tabular-nums">{{ fmtNum(u.exp) }}</td>
                <td class="px-3 py-3 text-right tabular-nums">
                  {{ fmtNum(u.attempts) }}
                  <div class="text-xs text-dimmed">{{ fmtNum(u.correct) }} correct</div>
                </td>
                <td class="px-3 py-3 text-right tabular-nums" :class="scoreClass(u.accuracy)">
                  {{ fmtPct(u.accuracy) }}
                  <div class="text-xs text-dimmed">{{ fmtPct(u.avgScore) }} avg</div>
                </td>
                <td class="px-3 py-3 text-right tabular-nums">{{ fmtNum(u.completedItems) }}</td>
                <td class="px-3 py-3 text-right tabular-nums">
                  {{ fmtNum(u.mistakesOpen) }} / {{ fmtNum(u.mistakesTotal) }}
                </td>
                <td class="px-3 py-3 text-right tabular-nums">
                  {{ fmtNum(u.docSectionsRead) }}
                  <div class="text-xs text-dimmed">{{ fmtNum(u.docReadEvents) }} events</div>
                </td>
                <td class="px-3 py-3 text-right text-xs text-muted">{{ fmtDate(u.lastActiveAt) }}</td>
                <td class="px-4 py-3 text-right">
                  <UButton size="xs" variant="soft" @click="openUser(u)">Details</UButton>
                </td>
              </tr>
              <tr v-if="!filteredUsers.length">
                <td colspan="10" class="px-4 py-10 text-center text-sm text-muted">No users match the filter.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </UCard>

      <!-- Recent attempts -->
      <UCard v-else :ui="{ body: 'p-0' }">
        <div class="overflow-x-auto">
          <table class="w-full min-w-[820px] text-sm">
            <thead class="bg-elevated/60 text-left text-xs uppercase text-muted">
              <tr>
                <th class="px-4 py-3 font-semibold">Time</th>
                <th class="px-3 py-3 font-semibold">User</th>
                <th class="px-3 py-3 font-semibold">Course</th>
                <th class="px-3 py-3 font-semibold">Question</th>
                <th class="px-3 py-3 font-semibold text-right">Result</th>
                <th class="px-3 py-3 font-semibold text-right">Duration</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="a in data.recentAttempts" :key="a.id" class="border-t border-default align-top">
                <td class="whitespace-nowrap px-4 py-3 text-xs text-muted">{{ fmtDate(a.createdAt) }}</td>
                <td class="whitespace-nowrap px-3 py-3">
                  <div class="text-highlighted">{{ a.name }}</div>
                  <div class="text-xs text-dimmed">{{ a.username }}</div>
                </td>
                <td class="max-w-[180px] px-3 py-3 text-xs text-muted">{{ a.subjectTitle || '—' }}</td>
                <td class="max-w-[420px] px-3 py-3">
                  <div class="text-xs text-dimmed">{{ a.code }} · {{ a.type }}</div>
                  <div class="line-clamp-2 text-xs text-muted">{{ a.title }}</div>
                </td>
                <td class="whitespace-nowrap px-3 py-3 text-right">
                  <UBadge :color="a.correct ? 'success' : 'error'" variant="subtle" size="xs">
                    {{ a.correct ? 'Correct' : 'Wrong' }} · {{ fmtPct(a.rate) }}
                  </UBadge>
                </td>
                <td class="whitespace-nowrap px-3 py-3 text-right text-xs text-muted">{{ fmtDurationMs(a.durationMs) }}</td>
              </tr>
              <tr v-if="!data.recentAttempts.length">
                <td colspan="6" class="px-4 py-10 text-center text-sm text-muted">No attempts in this range.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </UCard>
    </template>

    <!-- Course detail modal -->
    <UModal
      v-model:open="courseOpen"
      :title="courseDetail?.summary.title || 'Course detail'"
      :ui="{ content: 'max-w-6xl' }"
      scrollable
    >
      <template #body>
        <div v-if="courseLoading" class="py-12 text-center text-muted">
          Loading course detail…
        </div>
        <UAlert
          v-else-if="courseError"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          title="Failed to load course detail"
          :description="courseError"
        />
        <div v-else-if="courseDetail" class="space-y-6">
          <!-- Summary -->
          <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
            <UBadge color="neutral" variant="subtle">{{ courseDetail.summary.slug }}</UBadge>
            <span>{{ fmtNum(courseDetail.summary.questionCount) }} questions · {{ fmtNum(courseDetail.summary.cardCount) }} cards</span>
            <span v-if="courseDetail.summary.docId">
              {{ courseDetail.summary.docTitle }} · {{ fmtNum(courseDetail.summary.docSectionCount) }} sections
            </span>
          </div>
          <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div class="rounded-lg border border-default p-3">
              <div class="text-xs text-muted">Attempts</div>
              <div class="text-xl font-semibold">{{ fmtNum(courseDetail.summary.attempts) }}</div>
              <div class="text-xs text-dimmed">{{ fmtNum(courseDetail.summary.correct) }} correct</div>
            </div>
            <div class="rounded-lg border border-default p-3">
              <div class="text-xs text-muted">Accuracy</div>
              <div class="text-xl font-semibold" :class="scoreClass(courseDetail.summary.accuracy)">{{ fmtPct(courseDetail.summary.accuracy) }}</div>
              <div class="text-xs text-dimmed">avg score {{ fmtPct(courseDetail.summary.avgScore) }}</div>
            </div>
            <div class="rounded-lg border border-default p-3">
              <div class="text-xs text-muted">Active learners</div>
              <div class="text-xl font-semibold">{{ fmtNum(courseDetail.summary.activeUsers) }}</div>
              <div class="text-xs text-dimmed">{{ fmtNum(courseDetail.summary.completedItems) }} completed items</div>
            </div>
            <div class="rounded-lg border border-default p-3">
              <div class="text-xs text-muted">Reading</div>
              <div class="text-xl font-semibold">{{ fmtNum(courseDetail.summary.docSectionsRead) }}</div>
              <div class="text-xs text-dimmed">{{ fmtNum(courseDetail.summary.docReaders) }} readers · {{ fmtNum(courseDetail.summary.docReadEvents) }} events</div>
            </div>
            <div class="rounded-lg border border-default p-3">
              <div class="text-xs text-muted">Learning time</div>
              <div class="text-xl font-semibold">{{ fmtDurationMs(courseDetail.summary.timeMs) }}</div>
              <div class="text-xs text-dimmed">{{ fmtNum(courseDetail.summary.quizzes) }} quiz papers</div>
            </div>
            <div class="rounded-lg border border-default p-3">
              <div class="text-xs text-muted">Mistakes</div>
              <div class="text-xl font-semibold">{{ fmtNum(courseDetail.summary.mistakesOpen) }} / {{ fmtNum(courseDetail.summary.mistakesTotal) }}</div>
              <div class="text-xs text-dimmed">open / total</div>
            </div>
            <div class="rounded-lg border border-default p-3">
              <div class="text-xs text-muted">Favorites</div>
              <div class="text-xl font-semibold">{{ fmtNum(courseDetail.summary.favorites) }}</div>
              <div class="text-xs text-dimmed">saved items</div>
            </div>
            <div class="rounded-lg border border-default p-3">
              <div class="text-xs text-muted">Quiz avg score</div>
              <div class="text-xl font-semibold">{{ fmtPct(courseDetail.summary.quizAvgScore) }}</div>
              <div class="text-xs text-dimmed">{{ fmtNum(courseDetail.summary.quizUsers) }} quiz users</div>
            </div>
          </div>

          <!-- Per-user breakdown -->
          <section class="space-y-2">
            <h3 class="text-base font-semibold">Learner breakdown ({{ courseDetail.users.length }})</h3>
            <div class="max-h-72 overflow-auto rounded-lg border border-default">
              <table class="w-full min-w-[760px] text-sm">
                <thead class="sticky top-0 bg-elevated text-left text-xs uppercase text-muted">
                  <tr>
                    <th class="px-3 py-2 font-semibold">User</th>
                    <th class="px-3 py-2 font-semibold text-right">Attempts</th>
                    <th class="px-3 py-2 font-semibold text-right">Accuracy</th>
                    <th class="px-3 py-2 font-semibold text-right">Avg</th>
                    <th class="px-3 py-2 font-semibold text-right">Completed</th>
                    <th class="px-3 py-2 font-semibold text-right">Mistakes</th>
                    <th class="px-3 py-2 font-semibold text-right">Reading</th>
                    <th class="px-3 py-2 font-semibold text-right">Last active</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="u in courseDetail.users" :key="u.userId" class="border-t border-default">
                    <td class="px-3 py-2">
                      <div class="font-medium text-highlighted">{{ u.name }}</div>
                      <div class="text-xs text-dimmed">{{ u.username }}</div>
                    </td>
                    <td class="px-3 py-2 text-right tabular-nums">{{ fmtNum(u.attempts) }}</td>
                    <td class="px-3 py-2 text-right tabular-nums" :class="scoreClass(u.accuracy)">{{ fmtPct(u.accuracy) }}</td>
                    <td class="px-3 py-2 text-right tabular-nums">{{ fmtPct(u.avgScore) }}</td>
                    <td class="px-3 py-2 text-right tabular-nums">{{ fmtNum(u.completedItems) }}</td>
                    <td class="px-3 py-2 text-right tabular-nums">{{ fmtNum(u.mistakesOpen) }} / {{ fmtNum(u.mistakesTotal) }}</td>
                    <td class="px-3 py-2 text-right tabular-nums">{{ fmtNum(u.docSectionsRead) }}</td>
                    <td class="whitespace-nowrap px-3 py-2 text-right text-xs text-muted">{{ fmtDate(u.lastActiveAt) }}</td>
                  </tr>
                  <tr v-if="!courseDetail.users.length">
                    <td colspan="8" class="px-3 py-6 text-center text-sm text-muted">No learner activity in this range.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <!-- Top questions -->
          <section class="space-y-2">
            <h3 class="text-base font-semibold">Most attempted questions ({{ courseDetail.questions.length }})</h3>
            <div class="max-h-72 overflow-auto rounded-lg border border-default">
              <table class="w-full min-w-[720px] text-sm">
                <thead class="sticky top-0 bg-elevated text-left text-xs uppercase text-muted">
                  <tr>
                    <th class="px-3 py-2 font-semibold">Question</th>
                    <th class="px-3 py-2 font-semibold text-right">Attempts</th>
                    <th class="px-3 py-2 font-semibold text-right">Users</th>
                    <th class="px-3 py-2 font-semibold text-right">Accuracy</th>
                    <th class="px-3 py-2 font-semibold text-right">Avg</th>
                    <th class="px-3 py-2 font-semibold text-right">Last attempt</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="q in courseDetail.questions" :key="q.itemId" class="border-t border-default align-top">
                    <td class="max-w-[420px] px-3 py-2">
                      <div class="text-xs text-dimmed">{{ q.code }} · {{ q.type }} · {{ q.point }} marks</div>
                      <div class="line-clamp-2 text-xs text-muted">{{ q.title }}</div>
                    </td>
                    <td class="px-3 py-2 text-right tabular-nums">{{ fmtNum(q.attempts) }}</td>
                    <td class="px-3 py-2 text-right tabular-nums">{{ fmtNum(q.users) }}</td>
                    <td class="px-3 py-2 text-right tabular-nums" :class="scoreClass(q.accuracy)">{{ fmtPct(q.accuracy) }}</td>
                    <td class="px-3 py-2 text-right tabular-nums">{{ fmtPct(q.avgScore) }}</td>
                    <td class="whitespace-nowrap px-3 py-2 text-right text-xs text-muted">{{ fmtDate(q.lastAt) }}</td>
                  </tr>
                  <tr v-if="!courseDetail.questions.length">
                    <td colspan="6" class="px-3 py-6 text-center text-sm text-muted">No question attempts in this range.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <!-- Reading sections -->
          <section v-if="courseDetail.readingSections.length" class="space-y-2">
            <h3 class="text-base font-semibold">Most-read document sections ({{ courseDetail.readingSections.length }})</h3>
            <div class="max-h-64 overflow-auto rounded-lg border border-default">
              <table class="w-full min-w-[560px] text-sm">
                <thead class="sticky top-0 bg-elevated text-left text-xs uppercase text-muted">
                  <tr>
                    <th class="px-3 py-2 font-semibold">Section</th>
                    <th class="px-3 py-2 font-semibold text-right">Readers</th>
                    <th class="px-3 py-2 font-semibold text-right">Events</th>
                    <th class="px-3 py-2 font-semibold text-right">Last read</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="s in courseDetail.readingSections" :key="s.sectionId" class="border-t border-default">
                    <td class="px-3 py-2 text-xs text-muted">{{ s.title || `Section #${s.sectionId}` }}</td>
                    <td class="px-3 py-2 text-right tabular-nums">{{ fmtNum(s.users) }}</td>
                    <td class="px-3 py-2 text-right tabular-nums">{{ fmtNum(s.events) }}</td>
                    <td class="whitespace-nowrap px-3 py-2 text-right text-xs text-muted">{{ fmtDate(s.lastAt) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <!-- Recent attempts -->
          <section class="space-y-2">
            <h3 class="text-base font-semibold">Recent attempts in this course ({{ courseDetail.recentAttempts.length }})</h3>
            <div class="max-h-64 overflow-auto rounded-lg border border-default">
              <table class="w-full min-w-[680px] text-sm">
                <thead class="sticky top-0 bg-elevated text-left text-xs uppercase text-muted">
                  <tr>
                    <th class="px-3 py-2 font-semibold">Time</th>
                    <th class="px-3 py-2 font-semibold">User</th>
                    <th class="px-3 py-2 font-semibold">Question</th>
                    <th class="px-3 py-2 font-semibold text-right">Result</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="a in courseDetail.recentAttempts" :key="a.id" class="border-t border-default align-top">
                    <td class="whitespace-nowrap px-3 py-2 text-xs text-muted">{{ fmtDate(a.createdAt) }}</td>
                    <td class="whitespace-nowrap px-3 py-2 text-xs">{{ a.name }}</td>
                    <td class="max-w-[380px] px-3 py-2">
                      <div class="text-xs text-dimmed">{{ a.code }}</div>
                      <div class="line-clamp-1 text-xs text-muted">{{ a.title }}</div>
                    </td>
                    <td class="whitespace-nowrap px-3 py-2 text-right">
                      <UBadge :color="a.correct ? 'success' : 'error'" variant="subtle" size="xs">
                        {{ fmtPct(a.rate) }}
                      </UBadge>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </template>
    </UModal>

    <!-- User detail modal -->
    <UModal
      v-model:open="userOpen"
      :title="userDetail ? `${userDetail.user.name} · ${userDetail.user.username}` : 'User detail'"
      :ui="{ content: 'max-w-5xl' }"
      scrollable
    >
      <template #body>
        <div v-if="userLoading" class="py-12 text-center text-muted">
          Loading user detail…
        </div>
        <UAlert
          v-else-if="userError"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          title="Failed to load user detail"
          :description="userError"
        />
        <div v-else-if="userDetail" class="space-y-6">
          <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
            <UBadge :color="roleColor(userDetail.user.role)" variant="subtle">{{ userDetail.user.role }}</UBadge>
            <span>{{ userDetail.user.email }}</span>
            <span>Joined {{ fmtDate(userDetail.user.createdAt) }}</span>
            <span>Last login {{ fmtDate(userDetail.user.lastLoginAt) }}</span>
            <span>{{ fmtNum(userDetail.user.exp) }} EXP</span>
          </div>

          <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div class="rounded-lg border border-default p-3">
              <div class="text-xs text-muted">Attempts</div>
              <div class="text-xl font-semibold">{{ fmtNum(userDetail.summary.attempts) }}</div>
              <div class="text-xs text-dimmed">{{ fmtNum(userDetail.summary.correct) }} correct</div>
            </div>
            <div class="rounded-lg border border-default p-3">
              <div class="text-xs text-muted">Accuracy</div>
              <div class="text-xl font-semibold" :class="scoreClass(userDetail.summary.accuracy)">{{ fmtPct(userDetail.summary.accuracy) }}</div>
              <div class="text-xs text-dimmed">avg score {{ fmtPct(userDetail.summary.avgScore) }}</div>
            </div>
            <div class="rounded-lg border border-default p-3">
              <div class="text-xs text-muted">Completed items</div>
              <div class="text-xl font-semibold">{{ fmtNum(userDetail.summary.completedItems) }} / {{ fmtNum(userDetail.summary.trackedItems) }}</div>
              <div class="text-xs text-dimmed">{{ fmtNum(userDetail.summary.favorites) }} favorites</div>
            </div>
            <div class="rounded-lg border border-default p-3">
              <div class="text-xs text-muted">Reading</div>
              <div class="text-xl font-semibold">{{ fmtNum(userDetail.summary.readingSections) }}</div>
              <div class="text-xs text-dimmed">{{ fmtNum(userDetail.summary.readingDocs) }} docs · {{ fmtNum(userDetail.summary.readingEvents) }} events</div>
            </div>
            <div class="rounded-lg border border-default p-3">
              <div class="text-xs text-muted">Learning time</div>
              <div class="text-xl font-semibold">{{ fmtDurationMs(userDetail.summary.timeMs) }}</div>
              <div class="text-xs text-dimmed">{{ fmtNum(userDetail.summary.quizzes) }} quiz papers · {{ fmtSeconds(userDetail.summary.quizSeconds) }}</div>
            </div>
            <div class="rounded-lg border border-default p-3">
              <div class="text-xs text-muted">Mistakes</div>
              <div class="text-xl font-semibold">{{ fmtNum(userDetail.summary.mistakesOpen) }} / {{ fmtNum(userDetail.summary.mistakesTotal) }}</div>
              <div class="text-xs text-dimmed">open / total</div>
            </div>
            <div class="rounded-lg border border-default p-3">
              <div class="text-xs text-muted">Last active</div>
              <div class="text-sm font-semibold">{{ fmtDate(userDetail.summary.lastActiveAt) }}</div>
              <div class="text-xs text-dimmed">Asia/Shanghai</div>
            </div>
            <div class="rounded-lg border border-default p-3">
              <div class="text-xs text-muted">Courses touched</div>
              <div class="text-xl font-semibold">{{ fmtNum(userDetail.courses.length) }}</div>
              <div class="text-xs text-dimmed">{{ fmtNum(userDetail.recentAttempts.length) }} recent attempts</div>
            </div>
          </div>

          <!-- Detail tabs -->
          <div class="flex flex-wrap items-center gap-1 rounded-lg border border-default bg-elevated/50 p-1">
            <button
              v-for="t in userDetailTabs"
              :key="t.key"
              type="button"
              class="rounded-md px-3 py-1.5 text-xs font-medium transition-colors"
              :class="userDetailTab === t.key ? 'bg-default text-primary shadow-sm' : 'text-muted hover:text-default'"
              @click="userDetailTab = t.key"
            >
              {{ t.label }}
              <span class="ml-1 text-dimmed">
                {{ t.key === 'courses' ? userDetail.courses.length : t.key === 'attempts' ? userDetail.recentAttempts.length : t.key === 'mistakes' ? userDetail.mistakes.length : t.key === 'reading' ? userDetail.reading.length : userDetail.expLog.length }}
              </span>
            </button>
          </div>

          <!-- Course breakdown -->
          <div v-if="userDetailTab === 'courses'" class="max-h-80 overflow-auto rounded-lg border border-default">
            <table class="w-full min-w-[760px] text-sm">
              <thead class="sticky top-0 bg-elevated text-left text-xs uppercase text-muted">
                <tr>
                  <th class="px-3 py-2 font-semibold">Course</th>
                  <th class="px-3 py-2 font-semibold text-right">Attempts</th>
                  <th class="px-3 py-2 font-semibold text-right">Accuracy</th>
                  <th class="px-3 py-2 font-semibold text-right">Avg</th>
                  <th class="px-3 py-2 font-semibold text-right">Completed</th>
                  <th class="px-3 py-2 font-semibold text-right">Mistakes</th>
                  <th class="px-3 py-2 font-semibold text-right">Reading</th>
                  <th class="px-3 py-2 font-semibold text-right">Last active</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="c in userDetail.courses" :key="c.subjectId" class="border-t border-default">
                  <td class="max-w-[220px] px-3 py-2">
                    <div class="font-medium text-highlighted">{{ c.title }}</div>
                    <div class="text-xs text-dimmed">{{ c.slug }}</div>
                  </td>
                  <td class="px-3 py-2 text-right tabular-nums">{{ fmtNum(c.attempts) }}</td>
                  <td class="px-3 py-2 text-right tabular-nums" :class="scoreClass(c.accuracy)">{{ fmtPct(c.accuracy) }}</td>
                  <td class="px-3 py-2 text-right tabular-nums">{{ fmtPct(c.avgScore) }}</td>
                  <td class="px-3 py-2 text-right tabular-nums">{{ fmtNum(c.completedItems) }}</td>
                  <td class="px-3 py-2 text-right tabular-nums">{{ fmtNum(c.mistakesOpen) }} / {{ fmtNum(c.mistakesTotal) }}</td>
                  <td class="px-3 py-2 text-right tabular-nums">{{ fmtNum(c.docSectionsRead) }}</td>
                  <td class="whitespace-nowrap px-3 py-2 text-right text-xs text-muted">{{ fmtDate(c.lastActiveAt) }}</td>
                </tr>
                <tr v-if="!userDetail.courses.length">
                  <td colspan="8" class="px-3 py-6 text-center text-sm text-muted">No course activity in this range.</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Attempts -->
          <div v-else-if="userDetailTab === 'attempts'" class="max-h-96 overflow-auto rounded-lg border border-default">
            <table class="w-full min-w-[680px] text-sm">
              <thead class="sticky top-0 bg-elevated text-left text-xs uppercase text-muted">
                <tr>
                  <th class="px-3 py-2 font-semibold">Time</th>
                  <th class="px-3 py-2 font-semibold">Course</th>
                  <th class="px-3 py-2 font-semibold">Question</th>
                  <th class="px-3 py-2 font-semibold text-right">Result</th>
                  <th class="px-3 py-2 font-semibold text-right">Duration</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="a in userDetail.recentAttempts" :key="a.id" class="border-t border-default align-top">
                  <td class="whitespace-nowrap px-3 py-2 text-xs text-muted">{{ fmtDate(a.createdAt) }}</td>
                  <td class="max-w-[140px] px-3 py-2 text-xs text-muted">{{ a.subjectTitle || '—' }}</td>
                  <td class="max-w-[320px] px-3 py-2">
                    <div class="text-xs text-dimmed">{{ a.code }}</div>
                    <div class="line-clamp-2 text-xs text-muted">{{ a.title }}</div>
                  </td>
                  <td class="whitespace-nowrap px-3 py-2 text-right">
                    <UBadge :color="a.correct ? 'success' : 'error'" variant="subtle" size="xs">
                      {{ fmtPct(a.rate) }}
                    </UBadge>
                  </td>
                  <td class="whitespace-nowrap px-3 py-2 text-right text-xs text-muted">{{ fmtDurationMs(a.durationMs) }}</td>
                </tr>
                <tr v-if="!userDetail.recentAttempts.length">
                  <td colspan="5" class="px-3 py-6 text-center text-sm text-muted">No attempts in this range.</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Mistakes -->
          <div v-else-if="userDetailTab === 'mistakes'" class="max-h-96 overflow-auto rounded-lg border border-default">
            <table class="w-full min-w-[620px] text-sm">
              <thead class="sticky top-0 bg-elevated text-left text-xs uppercase text-muted">
                <tr>
                  <th class="px-3 py-2 font-semibold">Question</th>
                  <th class="px-3 py-2 font-semibold">Course</th>
                  <th class="px-3 py-2 font-semibold text-right">Wrong count</th>
                  <th class="px-3 py-2 font-semibold text-right">Status</th>
                  <th class="px-3 py-2 font-semibold text-right">Last wrong</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="m in userDetail.mistakes" :key="m.id" class="border-t border-default align-top">
                  <td class="max-w-[340px] px-3 py-2">
                    <div class="text-xs text-dimmed">{{ m.code }} · {{ m.type }}</div>
                    <div class="line-clamp-2 text-xs text-muted">{{ m.title }}</div>
                  </td>
                  <td class="max-w-[140px] px-3 py-2 text-xs text-muted">{{ m.subjectTitle || '—' }}</td>
                  <td class="px-3 py-2 text-right tabular-nums">{{ fmtNum(m.wrongCount) }}</td>
                  <td class="px-3 py-2 text-right">
                    <UBadge :color="m.resolved ? 'success' : 'warning'" variant="subtle" size="xs">
                      {{ m.resolved ? 'Resolved' : 'Open' }}
                    </UBadge>
                  </td>
                  <td class="whitespace-nowrap px-3 py-2 text-right text-xs text-muted">{{ fmtDate(m.lastWrongAt) }}</td>
                </tr>
                <tr v-if="!userDetail.mistakes.length">
                  <td colspan="5" class="px-3 py-6 text-center text-sm text-muted">No mistakes recorded.</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Reading -->
          <div v-else-if="userDetailTab === 'reading'" class="max-h-96 overflow-auto rounded-lg border border-default">
            <table class="w-full min-w-[620px] text-sm">
              <thead class="sticky top-0 bg-elevated text-left text-xs uppercase text-muted">
                <tr>
                  <th class="px-3 py-2 font-semibold">Document</th>
                  <th class="px-3 py-2 font-semibold">Course</th>
                  <th class="px-3 py-2 font-semibold text-right">Sections read</th>
                  <th class="px-3 py-2 font-semibold text-right">Events</th>
                  <th class="px-3 py-2 font-semibold text-right">Last read</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in userDetail.reading" :key="r.docId" class="border-t border-default">
                  <td class="px-3 py-2 text-xs text-muted">{{ r.docTitle || `Doc #${r.docId}` }}</td>
                  <td class="px-3 py-2 text-xs text-muted">{{ r.subjectTitle || '—' }}</td>
                  <td class="px-3 py-2 text-right tabular-nums">{{ fmtNum(r.sectionsRead) }}</td>
                  <td class="px-3 py-2 text-right tabular-nums">{{ fmtNum(r.events) }}</td>
                  <td class="whitespace-nowrap px-3 py-2 text-right text-xs text-muted">{{ fmtDate(r.lastAt) }}</td>
                </tr>
                <tr v-if="!userDetail.reading.length">
                  <td colspan="5" class="px-3 py-6 text-center text-sm text-muted">No reading activity in this range.</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- EXP log -->
          <div v-else class="max-h-96 overflow-auto rounded-lg border border-default">
            <table class="w-full min-w-[560px] text-sm">
              <thead class="sticky top-0 bg-elevated text-left text-xs uppercase text-muted">
                <tr>
                  <th class="px-3 py-2 font-semibold">Time</th>
                  <th class="px-3 py-2 font-semibold">Course</th>
                  <th class="px-3 py-2 font-semibold">Question</th>
                  <th class="px-3 py-2 font-semibold text-right">EXP</th>
                  <th class="px-3 py-2 font-semibold text-right">Correct</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(e, i) in userDetail.expLog" :key="i" class="border-t border-default align-top">
                  <td class="whitespace-nowrap px-3 py-2 text-xs text-muted">{{ fmtDate(e.createdAt) }}</td>
                  <td class="max-w-[140px] px-3 py-2 text-xs text-muted">{{ e.subjectTitle || '—' }}</td>
                  <td class="max-w-[280px] px-3 py-2">
                    <div class="text-xs text-dimmed">{{ e.code }}</div>
                    <div class="line-clamp-1 text-xs text-muted">{{ e.title }}</div>
                  </td>
                  <td class="px-3 py-2 text-right tabular-nums">+{{ fmtNum(e.exp) }}</td>
                  <td class="px-3 py-2 text-right">
                    <UBadge :color="e.correct ? 'success' : 'error'" variant="subtle" size="xs">{{ e.correct ? 'Yes' : 'No' }}</UBadge>
                  </td>
                </tr>
                <tr v-if="!userDetail.expLog.length">
                  <td colspan="5" class="px-3 py-6 text-center text-sm text-muted">No EXP records in this range.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>
    </UModal>
  </div>
</template>
