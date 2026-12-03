import { formatDate, formatDateTime, formatHijriDate, getLastMonths, getTodayIso, shiftDateIso } from './dateUtils.js'

export const PAGE_TITLES = {
  dashboard: 'القائمة الرئيسية',
  cases: 'سجل القضايا',
  sessions: 'جدول الجلسات',
  locations: 'حركة الملفات',
  chat: 'الدردشة والتواصل',
  reports: 'التقارير والإحصاءات',
  settings: 'لوحة التحكم',
}

export const INITIAL_FIELDS = ['رقم القضية', 'تاريخ القيد', 'المدعي', 'المدعى عليه', 'نوع القضية', 'الدائرة']
export const STANDARD_CASE_FIELDS = [
  'رقم القضية',
  'الموضوع',
  'المدعي',
  'المدعى عليه',
  'نوع القضية',
  'المحكمة',
  'الدائرة',
  'درجة التقاضي',
  'الأولوية',
  'الحالة',
  'تاريخ القيد',
  'الجلسة القادمة',
  'حائز الملف',
  'آخر نقل للملف',
]
export const CASE_LEVELS = ['ابتدائية', 'استئناف', 'عليا']
export const CASE_PRIORITIES = ['عادي', 'مهم', 'عاجل']
export const INITIAL_VIEWS = ['رقم القضية', 'الموضوع', 'المحكمة', 'الحالة', 'الجلسة القادمة', 'حائز الملف']
export const ALL_CASE_COLUMNS = [...STANDARD_CASE_FIELDS]
export const INITIAL_CASE_TYPES = ['مدني', 'تجاري', 'أحوال شخصية', 'جزائي', 'إداري']
export const INITIAL_COURTS = ['محكمة غرب الأمانة', 'محكمة جنوب الأمانة', 'محكمة تعز الابتدائية', 'محكمة صيرة الابتدائية', 'محكمة الاستئناف · عدن']
export const INITIAL_DEPARTMENTS = ['الدائرة المدنية الأولى', 'الدائرة التجارية الأولى', 'دائرة الأحوال الشخصية', 'الدائرة الجزائية', 'الشعبة الإدارية']
export const INITIAL_WORKFLOW_STAGES = ['مقيدة', 'منظورة', 'مؤجلة', 'للحكم', 'مكتملة']
export const INITIAL_REPORT_OPTIONS = ['القضايا بحسب النوع', 'الجلسات بحسب الدائرة', 'الملفات المنقولة']
export const INITIAL_SAVED_QUERIES = [
  { id: 'postponed-cases', name: 'القضايا المؤجلة', status: 'مؤجلة', term: '', sort: 'session' },
  { id: 'judgment-cases', name: 'القضايا المحجوزة للحكم', status: 'للحكم', term: '', sort: 'session' },
  { id: 'all-by-number', name: 'كل القضايا حسب الرقم', status: 'الكل', term: '', sort: 'caseNumber' },
]

export function normalizeWorkspaceState(state) {
  const rawQueries = Array.isArray(state?.savedQueries) ? state.savedQueries : []
  const savedQueries = rawQueries.map((query, index) => (
    typeof query === 'string'
      ? { id: `migrated-query-${index + 1}`, name: query, term: '', status: 'الكل', sort: 'session' }
      : query
  ))

  return {
    cases: Array.isArray(state?.cases) ? state.cases : [],
    sessions: Array.isArray(state?.sessions) ? state.sessions : [],
    customFields: Array.isArray(state?.customFields)
      ? state.customFields.filter((field) => !INITIAL_FIELDS.includes(field))
      : [],
    visibleColumns: Array.isArray(state?.visibleColumns) && state.visibleColumns.length > 0
      ? state.visibleColumns
      : INITIAL_VIEWS,
    savedQueries,
    caseTypes: Array.isArray(state?.caseTypes) && state.caseTypes.length > 0
      ? state.caseTypes
      : INITIAL_CASE_TYPES,
    courts: Array.isArray(state?.courts) && state.courts.length > 0
      ? state.courts
      : INITIAL_COURTS,
    departments: Array.isArray(state?.departments) && state.departments.length > 0
      ? state.departments
      : INITIAL_DEPARTMENTS,
    workflowStages: Array.isArray(state?.workflowStages) && state.workflowStages.length > 0
      ? state.workflowStages
      : INITIAL_WORKFLOW_STAGES,
    reportOptions: Array.isArray(state?.reportOptions) ? state.reportOptions : INITIAL_REPORT_OPTIONS,
    defaultPage: Object.hasOwn(PAGE_TITLES, state?.defaultPage) ? state.defaultPage : 'dashboard',
  }
}

export function generateNextCaseId(cases = [], now = new Date()) {
  const year = String(now.getFullYear())
  let maxNumber = 142
  for (const item of cases) {
    if (!item?.id) continue
    const match = String(item.id).match(/(\d{1,6})/)
    if (match) {
      const num = Number.parseInt(match[1], 10)
      if (!Number.isNaN(num) && num > maxNumber) maxNumber = num
    }
  }
  const nextNumber = String(maxNumber + 1).padStart(3, '0')
  let candidate = `ق م ${nextNumber}/${year}`
  const existingIds = new Set(cases.map((item) => item.id))
  let bump = 1
  while (existingIds.has(candidate)) {
    candidate = `ق م ${String(maxNumber + 1 + bump).padStart(3, '0')}/${year}`
    bump += 1
  }
  return candidate
}

export function scopeByCourt(items = [], activeCourt = 'جميع المحاكم') {
  if (!activeCourt || activeCourt === 'جميع المحاكم' || activeCourt === 'كل المحاكم') return items
  return items.filter((item) => item.court === activeCourt)
}

export function filterAndSortCases(cases = [], { search = '', statusFilter = 'الكل', caseSort = 'session', activeCourt = 'جميع المحاكم' } = {}) {
  const normalizedSearch = search.trim().toLowerCase()
  return scopeByCourt(cases, activeCourt)
    .filter((item) => {
      if (statusFilter !== 'الكل' && item.status !== statusFilter) return false
      if (!normalizedSearch) return true
      const customText = Object.values(item.customData ?? {}).join(' ')
      const haystack = `${item.id} ${item.subject} ${item.plaintiff} ${item.defendant} ${item.court} ${item.type} ${item.room || ''} ${customText}`.toLowerCase()
      return haystack.includes(normalizedSearch)
    })
    .sort((first, second) => {
      if (caseSort === 'caseNumber') return String(first.id).localeCompare(String(second.id), 'ar')
      if (caseSort === 'subject') return String(first.subject).localeCompare(String(second.subject), 'ar')
      if (caseSort === 'newest') {
        return String(second.registeredAt || '').localeCompare(String(first.registeredAt || ''))
      }
      return (first.session || '9999-12-31').localeCompare(second.session || '9999-12-31')
    })
}

export function paginateItems(items = [], page = 1, pageSize = 10) {
  const safePageSize = Math.max(1, pageSize)
  const totalItems = items.length
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize))
  const currentPage = Math.min(Math.max(1, page), totalPages)
  const startIndex = (currentPage - 1) * safePageSize
  const pagedItems = items.slice(startIndex, startIndex + safePageSize)
  return {
    items: pagedItems,
    currentPage,
    totalPages,
    totalItems,
    startIndex: totalItems === 0 ? 0 : startIndex + 1,
    endIndex: Math.min(startIndex + safePageSize, totalItems),
  }
}

export function computeDashboardMetrics(cases = [], sessions = [], activeCourt = 'جميع المحاكم', now = new Date()) {
  const scopedCases = scopeByCourt(cases, activeCourt)
  const scopedSessions = scopeByCourt(sessions, activeCourt)
  const today = getTodayIso(now)

  const active = scopedCases.filter((item) => item.status !== 'مكتملة').length
  const waiting = scopedCases.filter((item) => item.status === 'للحكم').length
  const completed = scopedCases.filter((item) => item.status === 'مكتملة').length
  const needsAttention = scopedCases
    .filter((item) => item.status === 'للحكم' || item.status === 'مؤجلة')
    .slice(0, 4)

  const todaySessions = scopedSessions.filter((session) => session.date === today && session.status !== 'ملغاة').length
  const upcomingSessions = [...scopedSessions]
    .filter((session) => session.date >= today && session.status !== 'ملغاة')
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))

  return {
    active,
    waiting,
    completed,
    totalCases: scopedCases.length,
    totalSessions: scopedSessions.length,
    todaySessions,
    upcomingSessions,
    needsAttention,
  }
}

export function computeChartData(cases = [], sessions = [], activeCourt = 'جميع المحاكم', now = new Date()) {
  const scopedCases = scopeByCourt(cases, activeCourt)
  const scopedSessions = scopeByCourt(sessions, activeCourt)
  const months = getLastMonths(6, now)

  const bars = months.map(({ yearMonth, label }) => {
    const monthSessions = scopedSessions.filter((session) => session.date?.startsWith(yearMonth)).length
    const monthCases = scopedCases.filter((item) => {
      const regDate = item.registeredAt || item.fileMovements?.at(-1)?.movedAt || ''
      return regDate.startsWith(yearMonth)
    }).length
    return { yearMonth, label, cases: monthCases, sessions: monthSessions }
  })

  const rawMax = Math.max(...bars.map((item) => Math.max(item.cases, item.sessions)), 0)
  const chartMax = rawMax <= 4 ? 4 : Math.ceil(rawMax / 4) * 4
  const step = chartMax / 4
  const yLabels = [chartMax, step * 3, step * 2, step, 0]
  const total = bars.reduce((sum, item) => sum + item.cases + item.sessions, 0)

  return { bars, chartMax, yLabels, total }
}

export function computeReportMetrics(cases = [], sessions = [], reportFilter = 'كل المحاكم', workflowStages = INITIAL_WORKFLOW_STAGES) {
  const reportCases = scopeByCourt(cases, reportFilter)
  const reportSessions = scopeByCourt(sessions, reportFilter)
  const completedCount = reportCases.filter((item) => item.status === 'مكتملة').length
  const avgSessions = reportCases.length ? Number((reportSessions.length / reportCases.length).toFixed(1)) : 0

  const categories = [...new Set(reportCases.map((item) => item.type).filter(Boolean))]
    .map((type) => ({ label: type, count: reportCases.filter((item) => item.type === type).length }))

  const byStage = workflowStages.map((stage) => ({
    label: stage,
    count: reportCases.filter((item) => item.status === stage).length,
  }))

  const byRoom = [...new Set(reportSessions.map((item) => item.room).filter(Boolean))]
    .map((room) => ({ label: room, count: reportSessions.filter((item) => item.room === room).length }))

  const byHolder = ['أمين السر', 'القاضي'].map((holder) => ({
    label: `لدى ${holder}`,
    count: reportCases.filter((item) => (item.fileHolder || 'أمين السر') === holder).length,
  }))

  const latestMovements = reportCases
    .flatMap((item) => (item.fileMovements ?? []).map((movement) => ({ ...movement, caseId: item.id, subject: item.subject })))
    .sort((first, second) => String(second.movedAt || '').localeCompare(String(first.movedAt || '')))
    .slice(0, 6)

  return {
    reportCases,
    reportSessions,
    completedCount,
    avgSessions,
    categories,
    byStage,
    byRoom,
    byHolder,
    latestMovements,
  }
}

export function filterAndSortLocations(cases = [], { holderFilter = 'الكل', locationSort = 'latest', activeCourt = 'جميع المحاكم' } = {}) {
  return scopeByCourt(cases, activeCourt)
    .filter((item) => {
      const holder = item.fileHolder || (item.status === 'للحكم' ? 'القاضي' : 'أمين السر')
      return holderFilter === 'الكل' || holder === holderFilter
    })
    .sort((first, second) => {
      const firstMoved = new Date(first.fileMovements?.[0]?.movedAt || 0).getTime()
      const secondMoved = new Date(second.fileMovements?.[0]?.movedAt || 0).getTime()
      return locationSort === 'latest' ? secondMoved - firstMoved : firstMoved - secondMoved
    })
}

export function buildCasesCsv(cases = []) {
  const rows = [
    ['رقم القضية', 'الموضوع', 'النوع', 'المحكمة', 'الحالة', 'تاريخ القيد (هجري)', 'موعد الجلسة', 'حائز الملف', 'آخر نقل للملف'],
    ...cases.map((item) => [
      item.id,
      item.subject,
      item.type,
      item.court,
      item.status,
      formatHijriDate(item.registeredAt),
      item.session || 'غير محدد',
      item.fileHolder || 'أمين السر',
      formatDateTime(item.fileMovements?.[0]?.movedAt),
    ]),
  ]
  return `\uFEFF${rows.map((row) => row.map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(',')).join('\n')}`
}

export function getCaseAlerts(cases = [], sessions = [], activeCourt = 'جميع المحاكم', now = new Date()) {
  const today = getTodayIso(now)
  const scopedCases = scopeByCourt(cases, activeCourt)
  const scopedSessions = scopeByCourt(sessions, activeCourt)
  const alerts = []

  for (const session of scopedSessions) {
    if (session.date === today && session.status !== 'ملغاة' && session.status !== 'منعقدة') {
      alerts.push({
        id: `session-${session.id}`,
        type: 'session',
        title: `جلسة اليوم · ${session.time}`,
        detail: `${session.subject} (${session.room})`,
        caseId: session.caseId,
      })
    }
  }

  for (const item of scopedCases) {
    if (item.status === 'للحكم') {
      alerts.push({
        id: `judgment-${item.id}`,
        type: 'judgment',
        title: `محجوزة للحكم · ${item.id}`,
        detail: item.subject,
        caseId: item.id,
      })
    }
  }

  return alerts.slice(0, 8)
}

export function createSampleWorkspaceData(now = new Date()) {
  const today = getTodayIso(now)
  const tomorrow = shiftDateIso(today, 1)
  const nextWeek = shiftDateIso(today, 4)
  const yesterday = shiftDateIso(today, -2)
  const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 12, 10, 0, 0).toISOString()
  const twoMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 2, 18, 9, 30, 0).toISOString()
  const nowIso = now.toISOString()

  const cases = [
    {
      id: `ق م 143/${now.getFullYear()}`,
      subject: 'مطالبة بمستحقات عقد توريد معدات طبية',
      type: 'تجاري',
      court: 'محكمة غرب الأمانة',
      plaintiff: 'شركة النخبة للتجهيزات',
      defendant: 'مؤسسة الرعاية الحديثة',
      room: 'الدائرة التجارية الأولى',
      priority: 'عاجل',
      status: 'منظورة',
      level: 'ابتدائية',
      session: tomorrow,
      clerk: 'أمين السر',
      registeredAt: nowIso,
      customData: {},
      fileHolder: 'أمين السر',
      fileMovements: [
        { from: null, holder: 'أمين السر', movedAt: nowIso, by: 'أمين السر', note: 'إيداع الملف عند القيد' },
      ],
      history: [
        { date: formatDateTime(nowIso), recordedAt: nowIso, label: 'تحديد جلسة المرافعة الأولى', by: 'أمين السر' },
        { date: formatDateTime(lastMonth), recordedAt: lastMonth, label: 'قيد القضية وإنشاء ملف جديد', by: 'أمين السر' },
      ],
    },
    {
      id: `ق م 144/${now.getFullYear()}`,
      subject: 'دعوى قسمة تركة عقارية وعقود إيجار',
      type: 'أحوال شخصية',
      court: 'محكمة غرب الأمانة',
      plaintiff: 'ورثة المرحوم عبدالله الصبري',
      defendant: 'سعيد عبدالله الصبري',
      room: 'دائرة الأحوال الشخصية',
      priority: 'مهم',
      status: 'للحكم',
      level: 'ابتدائية',
      session: today,
      clerk: 'أمين السر',
      registeredAt: lastMonth,
      customData: {},
      fileHolder: 'القاضي',
      fileMovements: [
        { from: 'أمين السر', holder: 'القاضي', movedAt: nowIso, by: 'أمين السر' },
        { from: null, holder: 'أمين السر', movedAt: lastMonth, by: 'أمين السر' },
      ],
      history: [
        { date: formatDateTime(nowIso), recordedAt: nowIso, label: 'تغيير مسار القضية إلى للحكم', by: 'القاضي' },
        { date: formatDateTime(lastMonth), recordedAt: lastMonth, label: 'قيد القضية وإنشاء ملف جديد', by: 'أمين السر' },
      ],
    },
    {
      id: `ق م 145/${now.getFullYear()}`,
      subject: 'نزاع حيازة أرض سكنية في حدة',
      type: 'مدني',
      court: 'محكمة جنوب الأمانة',
      plaintiff: 'خالد محمد الحداد',
      defendant: 'طارق علي السالمي',
      room: 'الدائرة المدنية الأولى',
      priority: 'عادي',
      status: 'مؤجلة',
      level: 'ابتدائية',
      session: nextWeek,
      clerk: 'أمين السر',
      registeredAt: twoMonthsAgo,
      customData: {},
      fileHolder: 'أمين السر',
      fileMovements: [
        { from: 'القاضي', holder: 'أمين السر', movedAt: lastMonth, by: 'القاضي' },
        { from: null, holder: 'أمين السر', movedAt: twoMonthsAgo, by: 'أمين السر' },
      ],
      history: [
        { date: formatDateTime(lastMonth), recordedAt: lastMonth, label: 'تغيير مسار القضية إلى مؤجلة لتقديم المستندات', by: 'القاضي' },
        { date: formatDateTime(twoMonthsAgo), recordedAt: twoMonthsAgo, label: 'قيد القضية وإنشاء ملف جديد', by: 'أمين السر' },
      ],
    },
    {
      id: `ق م 146/${now.getFullYear()}`,
      subject: 'إلغاء قرار إداري بوقف ترخيص منشأة',
      type: 'إداري',
      court: 'محكمة تعز الابتدائية',
      plaintiff: 'مصنع الأمل للصناعات الغذائية',
      defendant: 'مكتب الصناعة والتجارة',
      room: 'الشعبة الإدارية',
      priority: 'عادي',
      status: 'مكتملة',
      level: 'ابتدائية',
      session: yesterday,
      clerk: 'أمين السر',
      registeredAt: twoMonthsAgo,
      customData: {},
      fileHolder: 'أمين السر',
      fileMovements: [
        { from: 'القاضي', holder: 'أمين السر', movedAt: nowIso, by: 'أمين السر' },
      ],
      history: [
        { date: formatDateTime(nowIso), recordedAt: nowIso, label: 'تسجيل الحكم وإغلاق الملف', by: 'القاضي' },
      ],
    },
  ]

  const sessions = [
    {
      id: 'جلسة-sample-1',
      caseId: cases[1].id,
      date: today,
      time: '09:30',
      subject: cases[1].subject,
      court: cases[1].court,
      room: cases[1].room,
      status: 'للحكم',
    },
    {
      id: 'جلسة-sample-2',
      caseId: cases[0].id,
      date: tomorrow,
      time: '10:00',
      subject: cases[0].subject,
      court: cases[0].court,
      room: cases[0].room,
      status: 'قادمة',
    },
    {
      id: 'جلسة-sample-3',
      caseId: cases[2].id,
      date: nextWeek,
      time: '11:15',
      subject: cases[2].subject,
      court: cases[2].court,
      room: cases[2].room,
      status: 'قادمة',
    },
  ]

  return { cases, sessions }
}

export function getCaseFieldValue(item, field) {
  if (!item) return '—'
  if (field === 'رقم القضية') return item.id || '—'
  if (field === 'الموضوع') return item.subject || '—'
  if (field === 'المدعي') return item.plaintiff || '—'
  if (field === 'المدعى عليه') return item.defendant || '—'
  if (field === 'نوع القضية') return item.type || '—'
  if (field === 'المحكمة') return item.court || '—'
  if (field === 'الدائرة') return item.room || '—'
  if (field === 'درجة التقاضي') return item.level || 'ابتدائية'
  if (field === 'الأولوية') return item.priority || 'عادي'
  if (field === 'الحالة') return item.status || '—'
  if (field === 'تاريخ القيد') return formatHijriDate(item.registeredAt)
  if (field === 'الجلسة القادمة') return formatDate(item.session)
  if (field === 'حائز الملف') return item.fileHolder || (item.status === 'للحكم' ? 'القاضي' : 'أمين السر')
  if (field === 'آخر نقل للملف') return formatDateTime(item.fileMovements?.[0]?.movedAt)
  return item.customData?.[field] || '—'
}

export function addCustomFieldToState(managedFields = [], visibleColumns = [], rawName = '') {
  const clean = String(rawName).trim()
  if (!clean) return { ok: false, error: 'أدخل اسم الحقل أولاً' }
  if (STANDARD_CASE_FIELDS.includes(clean) || INITIAL_FIELDS.includes(clean)) {
    return { ok: false, error: 'هذا الاسم مخصص لحقل أساسي في النظام' }
  }
  if (managedFields.includes(clean)) {
    return { ok: false, error: 'هذا الحقل موجود بالفعل' }
  }
  const nextCustomFields = [...managedFields, clean]
  const nextVisibleColumns = visibleColumns.includes(clean) ? visibleColumns : [...visibleColumns, clean]
  return { ok: true, field: clean, customFields: nextCustomFields, visibleColumns: nextVisibleColumns }
}

export function renameCustomFieldInState({ customFields = [], visibleColumns = [], cases = [] }, oldName, rawNewName) {
  const clean = String(rawNewName).trim()
  if (!clean) return { ok: false, error: 'لا يمكن ترك اسم الحقل فارغاً' }
  if (STANDARD_CASE_FIELDS.includes(clean) || INITIAL_FIELDS.includes(clean)) {
    return { ok: false, error: 'هذا الاسم مخصص لحقل أساسي في النظام' }
  }
  if (clean !== oldName && customFields.includes(clean)) {
    return { ok: false, error: 'يوجد حقل آخر بهذا الاسم' }
  }
  if (clean === oldName) {
    return { ok: true, customFields, visibleColumns, cases }
  }

  const nextCustomFields = customFields.map((field) => (field === oldName ? clean : field))
  const nextVisibleColumns = visibleColumns.map((col) => (col === oldName ? clean : col))
  const nextCases = cases.map((item) => {
    if (!item.customData || !Object.hasOwn(item.customData, oldName)) return item
    const nextCustomData = { ...item.customData }
    nextCustomData[clean] = nextCustomData[oldName]
    delete nextCustomData[oldName]
    return { ...item, customData: nextCustomData }
  })

  return { ok: true, customFields: nextCustomFields, visibleColumns: nextVisibleColumns, cases: nextCases }
}

export function removeCustomFieldFromState({ customFields = [], visibleColumns = [], cases = [] }, targetName) {
  const nextCustomFields = customFields.filter((field) => field !== targetName)
  const remainingColumns = visibleColumns.filter((col) => col !== targetName)
  const nextVisibleColumns = remainingColumns.length > 0 ? remainingColumns : [INITIAL_VIEWS[0]]
  const nextCases = cases.map((item) => {
    if (!item.customData || !Object.hasOwn(item.customData, targetName)) return item
    const nextCustomData = { ...item.customData }
    delete nextCustomData[targetName]
    return { ...item, customData: nextCustomData }
  })
  return { customFields: nextCustomFields, visibleColumns: nextVisibleColumns, cases: nextCases }
}

function normalizeRegisteredAtValue(dateInput, existingIso, nowIso) {
  const trimmed = String(dateInput || '').trim()
  if (!trimmed) return existingIso || nowIso
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    if (existingIso && String(existingIso).slice(0, 10) === trimmed) return existingIso
    return `${trimmed}T09:00:00`
  }
  return trimmed
}

export function applyCaseSaveToWorkspace({
  cases = [],
  sessions = [],
  values = {},
  existingId = '',
  workflowStages = INITIAL_WORKFLOW_STAGES,
  departments = INITIAL_DEPARTMENTS,
  actorLabel = 'أمين السر',
  clerkLabel = 'أمين السر',
  now = new Date(),
}) {
  const nowIso = now.toISOString()
  const fallbackStage = workflowStages.includes('منظورة') ? 'منظورة' : (workflowStages[0] || 'مقيدة')
  const requestedStatus = workflowStages.includes(values.status) ? values.status : null

  if (!existingId) {
    const desiredId = String(values.id || '').trim() || generateNextCaseId(cases, now)
    if (cases.some((item) => item.id === desiredId)) {
      return { ok: false, error: `رقم القضية ${desiredId} مسجل بالفعل` }
    }
    const cleanCustomData = { ...(values.customData ?? {}) }
    const registeredAt = normalizeRegisteredAtValue(values.registeredAt, '', nowIso)
    const newItem = {
      ...values,
      id: desiredId,
      status: requestedStatus || fallbackStage,
      level: values.level || 'ابتدائية',
      session: String(values.session || '').trim(),
      room: values.room || departments[0] || 'الدائرة العامة',
      clerk: clerkLabel,
      priority: values.priority || 'عادي',
      registeredAt,
      customData: cleanCustomData,
      fileHolder: 'أمين السر',
      fileMovements: [{ from: null, holder: 'أمين السر', movedAt: nowIso, by: actorLabel, note: 'إيداع الملف عند القيد' }],
      history: [{ date: formatDateTime(nowIso), recordedAt: nowIso, label: 'قيد القضية وإنشاء ملف جديد', by: actorLabel }],
    }
    return {
      ok: true,
      caseId: desiredId,
      cases: [newItem, ...cases],
      sessions,
    }
  }

  const existing = cases.find((item) => item.id === existingId)
  if (!existing) return { ok: false, error: 'القضية المطلوب تعديلها غير موجودة' }

  const nextId = String(values.id || '').trim() || existingId
  if (nextId !== existingId && cases.some((item) => item.id === nextId)) {
    return { ok: false, error: `رقم القضية ${nextId} مستخدم لقضية أخرى` }
  }

  const nextStatus = requestedStatus || existing.status
  const nextRegisteredAt = normalizeRegisteredAtValue(values.registeredAt, existing.registeredAt, nowIso)
  const historyNote = nextId !== existingId ? `تحديث بيانات القضية (تعديل الرقم إلى ${nextId})` : 'تحديث بيانات القضية'
  const nextCase = {
    ...existing,
    ...values,
    id: nextId,
    status: nextStatus,
    level: values.level || existing.level || 'ابتدائية',
    priority: values.priority || existing.priority || 'عادي',
    session: values.session !== undefined ? String(values.session || '').trim() : (existing.session || ''),
    registeredAt: nextRegisteredAt,
    customData: values.customData ?? existing.customData ?? {},
    history: [
      { date: formatDateTime(nowIso), recordedAt: nowIso, label: historyNote, by: actorLabel },
      ...(existing.history ?? []),
    ],
  }

  const nextCases = cases.map((item) => (item.id === existingId ? nextCase : item))
  const nextSessions = sessions.map((session) => (
    session.caseId === existingId
      ? {
          ...session,
          caseId: nextId,
          subject: nextCase.subject,
          court: nextCase.court,
          room: nextCase.room,
        }
      : session
  ))

  return {
    ok: true,
    caseId: nextId,
    cases: nextCases,
    sessions: nextSessions,
  }
}

export function deleteCaseFromWorkspace({ cases = [], sessions = [], caseId } = {}) {
  const targetId = String(caseId || '').trim()
  const removedCase = cases.find((item) => item?.id === targetId) || null
  if (!removedCase) {
    return {
      ok: false,
      error: 'القضية غير موجودة',
      cases,
      sessions,
      removedCase: null,
      removedSessionIds: [],
    }
  }

  const removedSessionIds = sessions
    .filter((session) => session?.caseId === targetId)
    .map((session) => session.id)
    .filter(Boolean)

  return {
    ok: true,
    cases: cases.filter((item) => item?.id !== targetId),
    sessions: sessions.filter((session) => session?.caseId !== targetId),
    removedCase,
    removedSessionIds,
  }
}
