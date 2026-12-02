import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpLeft,
  ArrowUpDown,
  Bell,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  Clock3,
  FileArchive,
  FileText,
  Gavel,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  LogIn,
  LogOut,
  MoreHorizontal,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react'
import { configureServerEndpoint, createFirstAdmin, createUser, deleteUser, getBootstrapStatus, getServerEndpoint, getWorkspace, isLocalMode, listUsers, login as apiLogin, logout as apiLogout, restoreSession, saveWorkspace, updateUser } from './api.js'
import { flushLocalDatabase, getLocalValue, removeLocalValue, setLocalValue } from './localDatabase.js'
import './App.css'

const pageTitles = {
  dashboard: 'لوحة المتابعة',
  cases: 'سجل القضايا',
  sessions: 'جدول الجلسات',
  locations: 'حركة الملفات',
  reports: 'التقارير والإحصاءات',
  settings: 'إدارة النظام',
}

const navigation = [
  { id: 'dashboard', label: 'نظرة عامة', icon: LayoutDashboard },
  { id: 'cases', label: 'القضايا', icon: BriefcaseBusiness, count: '٢٤' },
  { id: 'sessions', label: 'الجلسات', icon: CalendarDays, count: '٠٦' },
  { id: 'locations', label: 'حركة الملفات', icon: FileArchive },
  { id: 'reports', label: 'التقارير', icon: Activity },
]

const initialFields = ['رقم القضية', 'تاريخ القيد', 'المدعي', 'المدعى عليه', 'نوع القضية', 'الدائرة']
const initialViews = ['رقم القضية', 'الموضوع', 'المحكمة', 'الحالة', 'الجلسة القادمة', 'حائز الملف']
const allCaseColumns = [...initialViews, 'المدعي', 'المدعى عليه', 'نوع القضية', 'الدائرة', 'آخر نقل للملف']
const initialCaseTypes = ['مدني', 'تجاري', 'أحوال شخصية', 'جزائي', 'إداري']
const initialCourts = ['محكمة غرب الأمانة', 'محكمة جنوب الأمانة', 'محكمة تعز الابتدائية', 'محكمة صيرة الابتدائية', 'محكمة الاستئناف · عدن']
const initialDepartments = ['الدائرة المدنية الأولى', 'الدائرة التجارية الأولى', 'دائرة الأحوال الشخصية', 'الدائرة الجزائية', 'الشعبة الإدارية']
const initialWorkflowStages = ['مقيدة', 'منظورة', 'مؤجلة', 'للحكم', 'مكتملة']
const initialSavedQueries = [
  { id: 'postponed-cases', name: 'القضايا المؤجلة', status: 'مؤجلة', term: '', sort: 'session' },
  { id: 'judgment-cases', name: 'القضايا المحجوزة للحكم', status: 'للحكم', term: '', sort: 'session' },
  { id: 'all-by-number', name: 'كل القضايا حسب الرقم', status: 'الكل', term: '', sort: 'caseNumber' },
]

function useStoredState(key, initialValue) {
  const [value, setValue] = useState(() => {
    try {
      const saved = getLocalValue(key)
      return saved ? JSON.parse(saved) : initialValue
    } catch {
      return initialValue
    }
  })

  useEffect(() => {
    setLocalValue(key, JSON.stringify(value))
  }, [key, value])

  return [value, setValue]
}

function formatDate(value) {
  if (!value) return 'غير محدد'
  return new Intl.DateTimeFormat('ar-YE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    calendar: 'gregory',
  }).format(new Date(`${value}T12:00:00`))
}

function formatNumber(value) {
  return Number(value).toLocaleString('ar-YE')
}

function formatDateTime(value) {
  if (!value) return 'غير مسجل'
  return new Intl.DateTimeFormat('ar-YE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    calendar: 'gregory',
  }).format(new Date(value))
}

function normalizeWorkspaceState(state) {
  const rawQueries = Array.isArray(state?.savedQueries) ? state.savedQueries : []
  const savedQueries = rawQueries.map((query, index) => typeof query === 'string'
    ? { id: `migrated-query-${index + 1}`, name: query, term: '', status: 'الكل', sort: 'session' }
    : query)
  return {
    cases: Array.isArray(state?.cases) ? state.cases : [],
    sessions: Array.isArray(state?.sessions) ? state.sessions : [],
    customFields: Array.isArray(state?.customFields) ? state.customFields.filter((field) => !initialFields.includes(field)) : [],
    visibleColumns: Array.isArray(state?.visibleColumns) ? state.visibleColumns : initialViews,
    savedQueries,
    caseTypes: Array.isArray(state?.caseTypes) ? state.caseTypes : initialCaseTypes,
    courts: Array.isArray(state?.courts) ? state.courts : initialCourts,
    departments: Array.isArray(state?.departments) ? state.departments : initialDepartments,
    workflowStages: Array.isArray(state?.workflowStages) ? state.workflowStages : initialWorkflowStages,
    reportOptions: Array.isArray(state?.reportOptions) ? state.reportOptions : [],
    defaultPage: Object.hasOwn(pageTitles, state?.defaultPage) ? state.defaultPage : 'dashboard',
  }
}

function readLocalWorkspaceBackup() {
  const read = (key, fallback) => {
    try {
      const value = getLocalValue(key)
      return value ? JSON.parse(value) : fallback
    } catch {
      return fallback
    }
  }
  const fields = read('qadaa-fields', initialFields)
  return normalizeWorkspaceState({
    cases: read('qadaa-cases', []),
    sessions: read('qadaa-sessions', []),
    customFields: fields.filter((field) => !initialFields.includes(field)),
    visibleColumns: read('qadaa-columns', initialViews),
    savedQueries: read('qadaa-query-definitions', read('qadaa-queries', initialSavedQueries)),
    caseTypes: read('qadaa-case-types', initialCaseTypes),
    courts: read('qadaa-courts', initialCourts),
    departments: read('qadaa-sections', initialDepartments),
    workflowStages: read('qadaa-workflow-stages', initialWorkflowStages),
    reportOptions: read('qadaa-reports', ['القضايا بحسب النوع', 'الجلسات بحسب الدائرة', 'الملفات المنقولة']),
    defaultPage: read('qadaa-default-page', 'dashboard'),
  })
}

function hasLocalWorkspaceData() {
  try {
    const cases = JSON.parse(getLocalValue('qadaa-cases') || '[]')
    return Array.isArray(cases) && cases.length > 0
  } catch {
    return false
  }
}

function hydrateWorkspaceState(value, setters) {
  const state = normalizeWorkspaceState(value)
  setters.setCases(state.cases)
  setters.setSessions(state.sessions)
  setters.setCustomFields([...initialFields, ...state.customFields])
  setters.setVisibleColumns(state.visibleColumns)
  setters.setSavedQueries(state.savedQueries)
  setters.setCaseTypes(state.caseTypes)
  setters.setCourts(state.courts)
  setters.setDepartments(state.departments)
  setters.setWorkflowStages(state.workflowStages)
  setters.setReportOptions(state.reportOptions)
  setters.setDefaultPage(state.defaultPage)
  setters.setActivePage(state.defaultPage)
  return state
}

function App() {
  const localMode = isLocalMode()
  const [serverEndpoint] = useState(getServerEndpoint)
  const [cases, setCases] = useStoredState('qadaa-cases', [])
  const [sessions, setSessions] = useStoredState('qadaa-sessions', [])
  const [role, setRole] = useStoredState('qadaa-role', 'clerk')
  const [authenticated, setAuthenticated] = useState(false)
  const [authReady, setAuthReady] = useState(false)
  const [setupRequired, setSetupRequired] = useState(false)
  const [authError, setAuthError] = useState('')
  const [syncStatus, setSyncStatus] = useState('checking')
  const [hasLegacyData, setHasLegacyData] = useState(hasLocalWorkspaceData)
  const [customFields, setCustomFields] = useStoredState('qadaa-fields', initialFields)
  const [savedQueries, setSavedQueries] = useStoredState('qadaa-query-definitions', initialSavedQueries)
  const [caseTypes, setCaseTypes] = useStoredState('qadaa-case-types', initialCaseTypes)
  const [courts, setCourts] = useStoredState('qadaa-courts', initialCourts)
  const [departments, setDepartments] = useStoredState('qadaa-sections', initialDepartments)
  const [workflowStages, setWorkflowStages] = useStoredState('qadaa-workflow-stages', initialWorkflowStages)
  const [reportOptions, setReportOptions] = useStoredState('qadaa-reports', ['القضايا بحسب النوع', 'الجلسات بحسب الدائرة', 'الملفات المنقولة'])
  const [visibleColumns, setVisibleColumns] = useStoredState('qadaa-columns', initialViews)
  const [defaultPage, setDefaultPage] = useStoredState('qadaa-default-page', 'dashboard')
  const [activePage, setActivePage] = useState(() => Object.hasOwn(pageTitles, defaultPage) ? defaultPage : 'dashboard')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('الكل')
  const [caseSort, setCaseSort] = useState('session')
  const [activeQueryId, setActiveQueryId] = useState('')
  const [holderFilter, setHolderFilter] = useState('الكل')
  const [locationSort, setLocationSort] = useState('latest')
  const [selectedId, setSelectedId] = useState(null)
  const [modal, setModal] = useState(null)
  const [settingsTab, setSettingsTab] = useState('الحقول')
  const [toast, setToast] = useState('')
  const [reportFilter, setReportFilter] = useState('كل المحاكم')
  const printTimestampRef = useRef(null)
  const workspaceSettersRef = useRef({ setCases, setSessions, setCustomFields, setVisibleColumns, setSavedQueries, setCaseTypes, setCourts, setDepartments, setWorkflowStages, setReportOptions, setDefaultPage, setActivePage })
  const remoteVersionRef = useRef(null)
  const lastSavedSignatureRef = useRef('')
  const syncQueueRef = useRef(Promise.resolve())
  const syncPausedRef = useRef(false)
  const syncInFlightRef = useRef(false)
  const managedCustomFields = customFields.filter((field) => !initialFields.includes(field))
  const workspaceState = {
    cases,
    sessions,
    customFields: managedCustomFields,
    visibleColumns,
    savedQueries,
    caseTypes,
    courts,
    departments,
    workflowStages,
    reportOptions,
    defaultPage,
  }
  const workspaceSignature = JSON.stringify(workspaceState)
  const latestWorkspaceRef = useRef(workspaceState)

  useEffect(() => {
    latestWorkspaceRef.current = JSON.parse(workspaceSignature)
  }, [workspaceSignature])

  async function handleLogin(username, password) {
    setAuthError('')
    const result = await apiLogin(username, password)
    if (!localMode) {
      const state = normalizeWorkspaceState(result.state)
      hydrateWorkspaceState(result.state, workspaceSettersRef.current)
      remoteVersionRef.current = result.version
      lastSavedSignatureRef.current = JSON.stringify(state)
    } else {
      remoteVersionRef.current = null
      lastSavedSignatureRef.current = workspaceSignature
    }
    setRole(result.user.role)
    syncPausedRef.current = false
    setSyncStatus(localMode ? 'local' : 'synced')
    setAuthenticated(true)
  }

  async function handleCreateFirstAdmin(username, password) {
    setAuthError('')
    const result = await createFirstAdmin(username, password)
    setRole(result.user.role)
    setSetupRequired(false)
    if (localMode) {
      remoteVersionRef.current = null
      lastSavedSignatureRef.current = workspaceSignature
    } else if (cases.length || sessions.length) {
      const localState = readLocalWorkspaceBackup()
      const saved = await saveWorkspace(localState, result.version)
      remoteVersionRef.current = saved.version
      lastSavedSignatureRef.current = JSON.stringify(normalizeWorkspaceState(localState))
    } else {
      const state = normalizeWorkspaceState(result.state)
      hydrateWorkspaceState(result.state, workspaceSettersRef.current)
      remoteVersionRef.current = result.version
      lastSavedSignatureRef.current = JSON.stringify(state)
    }
    syncPausedRef.current = false
    setSyncStatus(localMode ? 'local' : 'synced')
    setAuthenticated(true)
  }

  async function saveEndpoint(value) {
    if (value.trim() !== serverEndpoint && (cases.length || sessions.length)) {
      const confirmed = window.confirm('سيؤدي تغيير الخادم إلى تغيير الحسابات والبيانات المعروضة بعد تسجيل الدخول. صدّر نسخة احتياطية من تبويب البيانات أولاً. هل تريد المتابعة؟')
      if (!confirmed) return
    }
    try {
      configureServerEndpoint(value)
      await flushLocalDatabase()
      window.location.reload()
    } catch (error) {
      notify(error.message)
    }
  }

  function exportLegacyData() {
    const backup = {
      format: 'qadaa-workspace-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: readLocalWorkspaceBackup(),
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'نسخة-البيانات-المحلية-القديمة.json'
    link.click()
    URL.revokeObjectURL(url)
    setHasLegacyData(false)
  }

  async function handleLogout() {
    if (remoteVersionRef.current !== null && workspaceSignature !== lastSavedSignatureRef.current && !syncPausedRef.current) {
      syncWorkspace(latestWorkspaceRef.current)
      await syncQueueRef.current
    }
    try {
      await apiLogout()
    } catch {
      setAuthError('تعذر إنهاء جلسة الخادم. أعد المحاولة عند توفر الشبكة.')
    } finally {
      syncPausedRef.current = true
      remoteVersionRef.current = null
      lastSavedSignatureRef.current = ''
      setAuthenticated(false)
      setSyncStatus('checking')
      if (!localMode) {
        setCases([])
        setSessions([])
      }
      removeLocalValue('qadaa-authenticated')
    }
  }

  useEffect(() => {
    const migratedAt = new Date().toISOString()
    setCases((items) => items.map((item) => {
      if (item.fileHolder && Array.isArray(item.fileMovements) && !Object.hasOwn(item, 'location')) return item
      const holder = item.fileHolder || (item.status === 'للحكم' ? 'القاضي' : 'أمين السر')
      const caseData = { ...item }
      delete caseData.location
      return {
        ...caseData,
        fileHolder: holder,
        fileMovements: item.fileMovements ?? [{
          from: null,
          holder,
          movedAt: migratedAt,
          by: 'النظام',
          note: 'تسجيل الحيازة عند تحديث النظام',
        }],
      }
    }))
  }, [setCases])

  useEffect(() => {
    setDepartments((items) => {
      const validDepartments = items.filter((item) => item.includes('دائرة') || item.includes('الشعبة'))
      return validDepartments.length ? validDepartments : initialDepartments
    })
  }, [setDepartments])

  useEffect(() => {
    let active = true
    if (localMode) {
      setSyncStatus('local')
      getBootstrapStatus()
        .then((result) => { if (active) setSetupRequired(result.setupRequired) })
        .catch((error) => { if (active) setAuthError(error.message) })
        .finally(() => { if (active) setAuthReady(true) })
      return () => { active = false }
    }

    getBootstrapStatus()
      .then((result) => {
        if (active) setSetupRequired(result.setupRequired)
      })
      .catch(() => {})
    restoreSession()
      .then((result) => {
        if (!active || !result) return
        const state = normalizeWorkspaceState(result.state)
        hydrateWorkspaceState(result.state, workspaceSettersRef.current)
        setRole(result.user.role)
        remoteVersionRef.current = result.version
        lastSavedSignatureRef.current = JSON.stringify(state)
        syncPausedRef.current = false
        setSyncStatus('synced')
        setAuthenticated(true)
      })
      .catch((error) => {
        if (!active) return
        setSyncStatus('offline')
        if (error.status !== 401) setAuthError(error.message)
      })
      .finally(() => {
        if (active) setAuthReady(true)
      })
    return () => { active = false }
  }, [localMode, setRole, setAuthenticated, setAuthReady, setAuthError, setSyncStatus, setCases, setSessions, setCustomFields, setVisibleColumns, setSavedQueries, setCaseTypes, setCourts, setDepartments, setWorkflowStages, setReportOptions, setDefaultPage, setActivePage])

  const isClerk = role === 'clerk'
  const isAdmin = role === 'admin'
  const canManageCases = isClerk || isAdmin
  const roleLabel = isAdmin ? 'مدير النظام' : isClerk ? 'أمين السر' : 'القاضي'
  const selectedCase = cases.find((item) => item.id === selectedId)
  const activeQuery = savedQueries.find((query) => query.id === activeQueryId)
  const effectiveSearch = activeQuery ? activeQuery.term : search
  const effectiveStatus = activeQuery ? activeQuery.status : statusFilter
  const effectiveSort = activeQuery ? activeQuery.sort : caseSort
  const filteredCases = cases.filter((item) => {
    const text = `${item.id} ${item.subject} ${item.plaintiff} ${item.defendant} ${item.court} ${item.type} ${Object.values(item.customData ?? {}).join(' ')}`.toLowerCase()
    return text.includes(effectiveSearch.toLowerCase()) && (effectiveStatus === 'الكل' || item.status === effectiveStatus)
  }).sort((first, second) => {
    if (effectiveSort === 'caseNumber') return first.id.localeCompare(second.id, 'ar')
    if (effectiveSort === 'subject') return first.subject.localeCompare(second.subject, 'ar')
    return (first.session || '9999-12-31').localeCompare(second.session || '9999-12-31')
  })

  function notify(message) {
    setToast(message)
    window.setTimeout(() => setToast(''), 2800)
  }

  function keepConflictCopy(snapshot) {
    setLocalValue('qadaa-conflict-recovery', JSON.stringify({ savedAt: new Date().toISOString(), data: snapshot }))
  }

  function syncWorkspace(snapshot) {
    syncQueueRef.current = syncQueueRef.current.then(async () => {
      if (syncPausedRef.current || remoteVersionRef.current === null) return
      const signature = JSON.stringify(snapshot)
      if (signature === lastSavedSignatureRef.current) return
      syncInFlightRef.current = true
      setSyncStatus('syncing')
      try {
        const result = await saveWorkspace(snapshot, remoteVersionRef.current)
        remoteVersionRef.current = result.version
        lastSavedSignatureRef.current = signature
        setSyncStatus('synced')
      } catch (error) {
        if (error.status === 409) {
          syncPausedRef.current = true
          keepConflictCopy(snapshot)
          setSyncStatus('conflict')
          notify('تغيرت بيانات على جهاز آخر؛ حُفظت تعديلات هذا الجهاز كنسخة استعادة.')
        } else {
          setSyncStatus('offline')
        }
      } finally {
        syncInFlightRef.current = false
      }
    }).catch(() => setSyncStatus('offline'))
  }

  async function reloadLatestWorkspace() {
    try {
      const result = await getWorkspace()
      const state = normalizeWorkspaceState(result.state)
      hydrateWorkspaceState(result.state, workspaceSettersRef.current)
      remoteVersionRef.current = result.version
      lastSavedSignatureRef.current = JSON.stringify(state)
      syncPausedRef.current = false
      setSyncStatus('synced')
      notify('تم تحميل آخر نسخة من الخادم')
    } catch (error) {
      setSyncStatus('offline')
      notify(error.message)
    }
  }

  function downloadConflictCopy() {
    const saved = getLocalValue('qadaa-conflict-recovery')
    if (!saved) return notify('لا توجد نسخة تعارض محفوظة.')
    const url = URL.createObjectURL(new Blob([saved], { type: 'application/json;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'استعادة-تعديلات-محلية.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  useEffect(() => {
    if (!authenticated || syncPausedRef.current || remoteVersionRef.current === null || workspaceSignature === lastSavedSignatureRef.current) return undefined
    const timer = window.setTimeout(() => syncWorkspace(latestWorkspaceRef.current), 450)
    return () => window.clearTimeout(timer)
  }, [authenticated, workspaceSignature])

  useEffect(() => {
    if (!authenticated) return undefined
    let active = true
    const timer = window.setInterval(async () => {
      if (!active || remoteVersionRef.current === null || syncPausedRef.current || syncInFlightRef.current) return
      try {
        const result = await getWorkspace()
        if (result.version === remoteVersionRef.current) return
        if (JSON.stringify(latestWorkspaceRef.current) === lastSavedSignatureRef.current) {
          const state = normalizeWorkspaceState(result.state)
          hydrateWorkspaceState(result.state, workspaceSettersRef.current)
          remoteVersionRef.current = result.version
          lastSavedSignatureRef.current = JSON.stringify(state)
          setSyncStatus('synced')
        } else {
          syncPausedRef.current = true
          keepConflictCopy(latestWorkspaceRef.current)
          setSyncStatus('conflict')
        }
      } catch {
        setSyncStatus('offline')
      }
    }, 15000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [authenticated])

  function printCurrentPage() {
    if (printTimestampRef.current) {
      printTimestampRef.current.textContent = `تاريخ الطباعة: ${formatDateTime(new Date().toISOString())}`
    }
    window.print()
  }

  function applySavedQuery(queryId) {
    const query = savedQueries.find((item) => item.id === queryId)
    setActiveQueryId(query?.id ?? '')
    if (!query) return
    setSearch(query.term)
    setStatusFilter(query.status)
    setCaseSort(query.sort)
  }

  function updateCase(caseId, updates, eventLabel) {
    const recordedAt = new Date().toISOString()
    setCases((items) => items.map((item) => item.id === caseId
      ? {
          ...item,
          ...updates,
          history: eventLabel
            ? [{ date: formatDateTime(recordedAt), recordedAt, label: eventLabel, by: isAdmin ? 'مدير النظام' : isClerk ? 'أمين السر' : 'القاضي' }, ...item.history]
            : item.history,
        }
      : item))
  }

  function recordWorkflowStage(caseId, nextStage) {
    if (!workflowStages.includes(nextStage)) return
    const item = cases.find((entry) => entry.id === caseId)
    if (!item || item.status === nextStage) return
    updateCase(caseId, { status: nextStage }, `تغيير مسار القضية إلى ${nextStage}`)
    notify(`تم تحديث المسار إلى ${nextStage}`)
  }

  function moveFile(caseId, nextHolder) {
    if (!['أمين السر', 'القاضي'].includes(nextHolder)) return
    const selected = cases.find((item) => item.id === caseId)
    if (!selected) return
    const currentHolder = selected.fileHolder || (selected.status === 'للحكم' ? 'القاضي' : 'أمين السر')
    if (currentHolder === nextHolder) {
      notify(`الملف مسجل حالياً لدى ${nextHolder}`)
      return
    }
    const movement = {
      from: currentHolder,
      holder: nextHolder,
      movedAt: new Date().toISOString(),
      by: isAdmin ? 'مدير النظام' : isClerk ? 'أمين السر' : 'القاضي',
    }
    updateCase(caseId, {
      fileHolder: nextHolder,
      fileMovements: [movement, ...(selected.fileMovements ?? [])],
    }, `نقل الملف من ${currentHolder} إلى ${nextHolder}`)
    notify(`تم تسجيل تسليم الملف إلى ${nextHolder}`)
  }

  function createCase(values) {
    const newItem = {
      ...values,
      id: `ق م ${String(cases.length + 143).padStart(3, '0')}/٢٠٢٦`,
      status: 'منظورة',
      level: 'ابتدائية',
      session: '',
      room: values.room || 'الدائرة العامة',
      clerk: 'أمين السر / المستخدم الحالي',
      priority: values.priority || 'عادي',
      customData: values.customData ?? {},
      fileHolder: 'أمين السر',
      fileMovements: [{ from: null, holder: 'أمين السر', movedAt: new Date().toISOString(), by: 'أمين السر', note: 'إيداع الملف عند القيد' }],
      history: [{ date: 'اليوم', label: 'قيد القضية وإنشاء ملف جديد', by: 'أمين السر' }],
    }
    setCases((items) => [newItem, ...items])
    setModal(null)
    notify('تم قيد القضية بنجاح')
  }

  function saveCase(values, existingId) {
    if (!existingId) {
      createCase(values)
      return
    }
    updateCase(existingId, values, 'تحديث بيانات القضية')
    setModal(null)
    notify('تم تحديث بيانات القضية')
  }

  function createSession(values) {
    const selected = cases.find((item) => item.id === values.caseId)
    if (!selected) return
    const session = {
      ...values,
      id: `جلسة-${Date.now()}`,
      subject: selected.subject,
      court: selected.court,
      room: selected.room,
      status: 'قادمة',
    }
    setSessions((items) => [...items, session].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)))
    updateCase(selected.id, { session: values.date }, `تحديد جلسة بتاريخ ${formatDate(values.date)} الساعة ${values.time}`)
    setModal(null)
    notify('تمت إضافة موعد الجلسة')
  }

  function exportReport() {
    const rows = [
      ['رقم القضية', 'الموضوع', 'النوع', 'المحكمة', 'الحالة', 'موعد الجلسة', 'حائز الملف', 'آخر نقل للملف'],
      ...cases
        .filter((item) => reportFilter === 'كل المحاكم' || item.court.includes(reportFilter))
        .map((item) => [item.id, item.subject, item.type, item.court, item.status, item.session, item.fileHolder || 'أمين السر', formatDateTime(item.fileMovements?.[0]?.movedAt)]),
    ]
    const csv = `\uFEFF${rows.map((row) => row.map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(',')).join('\n')}`
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    link.download = 'تقرير-القضايا.csv'
    link.click()
    URL.revokeObjectURL(link.href)
    notify('تم تنزيل التقرير بصيغة CSV')
  }

  function exportBackup() {
    const backup = {
      format: 'qadaa-workspace-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: { cases, sessions, customFields: managedCustomFields, visibleColumns, savedQueries, caseTypes, courts, departments, workflowStages, reportOptions, defaultPage },
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `نسخة-نظام-القضايا-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    URL.revokeObjectURL(url)
    notify('تم تنزيل النسخة الاحتياطية')
  }

  async function importBackup(file) {
    try {
      const backup = JSON.parse(await file.text())
      const data = backup.data ?? backup
      if (!Array.isArray(data.cases) || !Array.isArray(data.sessions) || data.cases.some((item) => typeof item.id !== 'string')) {
        throw new Error('Invalid backup')
      }
      setCases(data.cases)
      setSessions(data.sessions)
      if (Array.isArray(data.customFields)) setCustomFields([...initialFields, ...data.customFields.filter((field) => !initialFields.includes(field))])
      if (Array.isArray(data.visibleColumns)) setVisibleColumns(data.visibleColumns)
      if (Array.isArray(data.savedQueries)) setSavedQueries(data.savedQueries)
      if (Array.isArray(data.caseTypes)) setCaseTypes(data.caseTypes)
      if (Array.isArray(data.courts)) setCourts(data.courts)
      if (Array.isArray(data.departments)) setDepartments(data.departments)
      if (Array.isArray(data.workflowStages)) setWorkflowStages(data.workflowStages)
      if (Array.isArray(data.reportOptions)) setReportOptions(data.reportOptions)
      if (Object.hasOwn(pageTitles, data.defaultPage)) setDefaultPage(data.defaultPage)
      notify('تمت استعادة البيانات والإعدادات')
    } catch {
      notify('تعذرت الاستعادة: ملف النسخة غير صالح')
    }
  }

  const upcomingSessions = [...sessions]
    .filter((item) => item.date >= '2026-12-01')
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
    .slice(0, 4)
  const printCriteria = activePage === 'cases'
    ? `${activeQuery ? `الاستعلام: ${activeQuery.name}` : `الحالة: ${statusFilter}`} · الترتيب: ${caseSort === 'session' ? 'موعد الجلسة' : caseSort === 'caseNumber' ? 'رقم القضية' : 'الموضوع'}${search ? ` · البحث: ${search}` : ''}`
    : activePage === 'locations'
      ? `الحائز: ${holderFilter} · الترتيب: ${locationSort === 'latest' ? 'الأحدث نقلاً' : 'الأقدم نقلاً'}`
      : activePage === 'reports'
        ? `المحكمة: ${reportFilter}`
        : activePage === 'sessions'
          ? 'مرتبة حسب التاريخ والوقت'
          : 'العرض الحالي'

  if (!authReady) {
    return <main className="auth-loading" dir="rtl"><RefreshCw size={19} /><span>جارٍ التحقق من جلسة الدخول...</span></main>
  }

  if (setupRequired) {
    return <FirstAdminSetup onCreate={handleCreateFirstAdmin} localMode={localMode} />
  }

  if (!authenticated) {
    return <LoginScreen onLogin={handleLogin} authError={authError} hasLegacyData={hasLegacyData} onExportLegacy={exportLegacyData} localMode={localMode} />
  }

  return (
    <div className={`app-shell ${selectedCase ? 'has-open-case' : ''}`} dir="rtl">
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-mark"><Scale size={23} strokeWidth={1.7} /></div>
          <div>
            <strong>نظام القضايا</strong>
            <span>إدارة أعمال المحاكم</span>
          </div>
        </div>

        <div className="court-switcher">
          <div className="court-symbol"><Gavel size={17} /></div>
          <div className="court-name"><span>المحكمة النشطة</span><strong>محكمة غرب الأمانة</strong></div>
          <ChevronDown size={15} />
        </div>

        <div className="nav-caption">مساحة العمل</div>
        <nav className="primary-nav" aria-label="التنقل الرئيسي">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" title={label} aria-label={label} className={`nav-item ${activePage === id ? 'active' : ''}`} onClick={() => setActivePage(id)}>
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {(id === 'cases' || id === 'sessions') && <small>{formatNumber(id === 'cases' ? cases.length : sessions.length)}</small>}
            </button>
          ))}
          {isAdmin && (
            <button type="button" title="إدارة النظام" aria-label="إدارة النظام" className={`nav-item ${activePage === 'settings' ? 'active' : ''}`} onClick={() => setActivePage('settings')}>
              <Settings2 size={18} strokeWidth={1.8} /><span>إدارة النظام</span>
            </button>
          )}
        </nav>

        <div className="sidebar-rule" />
        <div className="nav-caption">ملخص اليوم</div>
        <div className="sidebar-summary">
          <div><span className="summary-dot green" />جلسات اليوم<strong>{formatNumber(sessions.filter((session) => session.date === new Date().toISOString().slice(0, 10)).length)}</strong></div>
          <div><span className="summary-dot amber" />بحاجة لمتابعة<strong>{formatNumber(cases.filter((item) => item.status === 'للحكم' || item.status === 'مؤجلة').length)}</strong></div>
        </div>

        <div className="sidebar-bottom">
          <div className="secure-note"><ShieldCheck size={17} /><span>وصول مخصص<br /><strong>حسب الصلاحيات</strong></span></div>
          <div className="profile-row">
            <div className="avatar">{isAdmin ? 'م' : isClerk ? 'س' : 'ق'}</div>
            <div><strong>{isAdmin ? 'مدير النظام' : isClerk ? 'أمين السر' : 'القاضي المناوب'}</strong><span>{roleLabel}</span></div>
            <button type="button" className="icon-button logout-button" aria-label="تسجيل الخروج" title="تسجيل الخروج" onClick={handleLogout}><LogOut size={16} /></button>
          </div>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="mobile-brand"><div className="brand-mark"><Scale size={20} /></div><strong>نظام القضايا</strong></div>
          <div className="top-context"><span>الجمهورية اليمنية</span><span className="context-divider">/</span><span>{pageTitles[activePage]}</span></div>
          <div className="top-actions">
            <label className="global-search"><Search size={16} /><input value={search} onChange={(event) => { setSearch(event.target.value); setActiveQueryId('') }} placeholder="ابحث برقم القضية أو الاسم" /><kbd>⌘ K</kbd></label>
            <span className={`sync-indicator sync-${syncStatus}`} title={`حالة التخزين: ${syncStatus}`} aria-live="polite">{syncStatus === 'local' ? <HardDrive size={15} /> : syncStatus === 'offline' || syncStatus === 'conflict' ? <CloudOff size={15} /> : syncStatus === 'syncing' || syncStatus === 'checking' ? <RefreshCw size={15} /> : <Cloud size={15} />}<span>{syncStatus === 'local' ? 'محلي' : syncStatus === 'synced' ? 'متصل' : syncStatus === 'syncing' || syncStatus === 'checking' ? 'مزامنة' : syncStatus === 'conflict' ? 'تعارض' : 'غير متصل'}</span></span>
            <button type="button" className="print-action" onClick={printCurrentPage} aria-label="طباعة الصفحة الحالية" title="طباعة الصفحة الحالية أو حفظها PDF"><Printer size={16} /><span>طباعة</span></button>
            <button type="button" className="icon-button notification-button" aria-label="الإشعارات" title="الإشعارات"><Bell size={18} /><i /></button>
            <span className="role-tag"><ShieldCheck size={14} />{roleLabel}</span>
            <button type="button" className="icon-button header-logout" aria-label="تسجيل الخروج" title="تسجيل الخروج" onClick={handleLogout}><LogOut size={16} /></button>
          </div>
        </header>

        {syncStatus === 'conflict' && <div className="sync-conflict" role="alert"><span>يوجد تحديث أحدث على الخادم. احفظ نسخة تعديلات هذا الجهاز أو حمّل النسخة الأحدث.</span><button type="button" className="button-secondary" onClick={downloadConflictCopy}><ArrowDownToLine size={14} />حفظ تعديلات هذا الجهاز</button><button type="button" className="button-primary" onClick={reloadLatestWorkspace}><RefreshCw size={14} />تحميل آخر نسخة</button></div>}

        <main className="main-content">
          <div className="print-report-header">
            <div className="print-report-brand"><span className="brand-mark"><Scale size={19} /></span><span><strong>نظام إدارة القضايا</strong><small>الجمهورية اليمنية · محكمة غرب الأمانة</small></span></div>
            <div className="print-report-meta"><h2>{pageTitles[activePage]}</h2><span ref={printTimestampRef}>تاريخ الطباعة: —</span><span>{printCriteria}</span></div>
          </div>
          <div className="page-heading">
            <div>
              <div className="eyebrow"><span className="live-dot" />الثلاثاء، ١ ديسمبر ٢٠٢٦ <span className="eyebrow-divider">·</span> صنعاء</div>
              <h1>{activePage === 'dashboard' ? 'مساحة عمل ' : ''}{activePage === 'dashboard' ? (isAdmin ? 'مدير النظام' : isClerk ? 'أمين السر' : 'القاضي') : pageTitles[activePage]}</h1>
              {activePage === 'dashboard' && <p className="page-subtitle">إليك ملخص سير القضايا والجلسات في المحكمة اليوم.</p>}
            </div>
            {canManageCases && activePage !== 'settings' && (
              <button type="button" className="button-primary" onClick={() => setModal(activePage === 'sessions' ? 'session' : 'case')}>
                <Plus size={17} />{activePage === 'sessions' ? 'جدولة جلسة' : 'قيد قضية جديدة'}
              </button>
            )}
          </div>

          {activePage === 'dashboard' && <Dashboard cases={cases} sessions={upcomingSessions} onNavigate={setActivePage} onSelect={setSelectedId} />}
          {activePage === 'cases' && <CasesPage cases={filteredCases} search={search} setSearch={(value) => { setSearch(value); setActiveQueryId('') }} statusFilter={statusFilter} setStatusFilter={(value) => { setStatusFilter(value); setActiveQueryId('') }} caseSort={caseSort} setCaseSort={(value) => { setCaseSort(value); setActiveQueryId('') }} workflowStages={workflowStages} savedQueries={savedQueries} activeQueryId={activeQueryId} onApplyQuery={applySavedQuery} customFields={managedCustomFields} visibleColumns={visibleColumns} onSelect={setSelectedId} />}
          {activePage === 'sessions' && <SessionsPage sessions={sessions} onSelect={(id) => setSelectedId(id)} onSchedule={() => setModal('session')} isClerk={canManageCases} />}
          {activePage === 'locations' && <LocationsPage cases={cases} holderFilter={holderFilter} setHolderFilter={setHolderFilter} locationSort={locationSort} setLocationSort={setLocationSort} onMove={moveFile} onSelect={setSelectedId} />}
          {activePage === 'reports' && <ReportsPage cases={cases} sessions={sessions} courts={courts} reportOptions={reportOptions} workflowStages={workflowStages} reportFilter={reportFilter} setReportFilter={setReportFilter} onExport={exportReport} />}
          {activePage === 'settings' && isAdmin && (
            <SettingsPage
              settingsTab={settingsTab}
              setSettingsTab={setSettingsTab}
              customFields={managedCustomFields}
              setCustomFields={(items) => setCustomFields([...initialFields, ...items.filter((item) => !initialFields.includes(item))])}
              visibleColumns={visibleColumns}
              setVisibleColumns={setVisibleColumns}
              savedQueries={savedQueries}
              setSavedQueries={setSavedQueries}
              courts={courts}
              setCourts={setCourts}
              departments={departments}
              setDepartments={setDepartments}
              workflowStages={workflowStages}
              setWorkflowStages={setWorkflowStages}
              caseTypes={caseTypes}
              setCaseTypes={setCaseTypes}
              reportOptions={reportOptions}
              setReportOptions={setReportOptions}
              defaultPage={defaultPage}
              setDefaultPage={setDefaultPage}
              serverEndpoint={serverEndpoint}
              localMode={localMode}
              onSaveServerEndpoint={saveEndpoint}
              workflowInUse={cases.map((item) => item.status)}
              caseCount={cases.length}
              sessionCount={sessions.length}
              onExportBackup={exportBackup}
              onImportBackup={importBackup}
              notify={notify}
            />
          )}
          {activePage === 'settings' && !isAdmin && <AccessNotice />}
        </main>

        <footer className="workspace-footer"><span>نظام إدارة القضايا والجلسات</span><span>بيئة تجريبية · محكمة غرب الأمانة</span><span>نسخة ١.٠</span></footer>
      </div>

      {selectedCase && (
        <CaseDrawer
          key={selectedCase.id}
          item={selectedCase}
          role={role}
          workflowStages={workflowStages}
          onClose={() => setSelectedId(null)}
          onUpdate={updateCase}
          onMove={moveFile}
          onWorkflowChange={recordWorkflowStage}
          onEdit={() => setModal({ type: 'edit-case', caseId: selectedCase.id })}
          onNotify={notify}
        />
      )}

      {modal === 'case' && <CaseModal onClose={() => setModal(null)} onSave={saveCase} caseTypes={caseTypes} courts={courts} departments={departments} customFields={managedCustomFields} />}
      {modal?.type === 'edit-case' && selectedCase && <CaseModal key={selectedCase.id} item={selectedCase} onClose={() => setModal(null)} onSave={saveCase} caseTypes={caseTypes} courts={courts} departments={departments} customFields={managedCustomFields} />}
      {modal === 'session' && <SessionModal cases={cases} onClose={() => setModal(null)} onSave={createSession} />}
      {toast && <div className="toast"><span><Check size={15} /></span>{toast}</div>}
    </div>
  )
}

function Dashboard({ cases, sessions, onNavigate, onSelect }) {
  const chartBars = Array.from({ length: 6 }, (_, offset) => {
    const date = new Date()
    date.setDate(1)
    date.setMonth(date.getMonth() - (5 - offset))
    const yearMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    const monthSessions = sessions.filter((session) => session.date?.startsWith(yearMonth)).length
    const monthCases = cases.filter((item) => item.registeredAt?.startsWith(yearMonth)).length
    return {
      label: new Intl.DateTimeFormat('ar-YE', { month: 'short' }).format(date),
      sessions: monthSessions,
      cases: monthCases,
    }
  })
  const chartMax = Math.max(...chartBars.map((item) => Math.max(item.sessions, item.cases)), 1)
  const chartMonthsTotal = chartBars.reduce((sum, item) => sum + item.cases + item.sessions, 0)
  const active = cases.filter((item) => item.status !== 'مكتملة').length
  const waiting = cases.filter((item) => item.status === 'للحكم').length
  const today = new Date().toISOString().slice(0, 10)
  const todaySessions = sessions.filter((session) => session.date === today).length
  const completed = cases.filter((item) => item.status === 'مكتملة').length
  const stats = [
    { label: 'إجمالي القضايا النشطة', value: formatNumber(active), change: 'قضية قيد الإجراء', icon: BriefcaseBusiness, color: 'green' },
    { label: 'جلسات اليوم', value: formatNumber(todaySessions), change: `${formatNumber(sessions.length)} جلسة في الأجندة`, icon: CalendarDays, color: 'blue' },
    { label: 'محجوزة للحكم', value: formatNumber(waiting), change: 'تحتاج متابعة', icon: Gavel, color: 'amber' },
    { label: 'ملفات مكتملة', value: formatNumber(completed), change: 'مكتملة في السجل', icon: FileArchive, color: 'coral' },
  ]

  return (
    <>
      <section className="stats-grid" aria-label="ملخص القضايا">
        {stats.map(({ label, value, change, icon: Icon, color }, index) => (
          <article className={`stat-block stat-${color}`} key={label} style={{ '--delay': `${index * 70}ms` }}>
            <div className="stat-top"><span>{label}</span><span className="stat-icon"><Icon size={17} /></span></div>
            <div className="stat-value">{value}</div>
            <div className="stat-foot"><span className="stat-indicator" />{change}</div>
          </article>
        ))}
      </section>

      <section className="overview-grid">
        <article className="panel workload-panel">
          <div className="panel-heading">
            <div><span className="section-kicker">نظرة تحليلية</span><h2>حركة القضايا</h2></div>
            <button type="button" className="text-button" onClick={() => onNavigate('reports')}>التقارير <ArrowLeft size={15} /></button>
          </div>
          <div className="chart-summary"><strong>{formatNumber(chartMonthsTotal)}</strong><span>سجل وجلسات خلال آخر ٦ أشهر</span></div>
          <div className="chart-area" role="img" aria-label="رسم بياني لحركة القضايا خلال الأشهر الستة الماضية">
            <div className="chart-y-labels"><span>٢٠</span><span>١٥</span><span>١٠</span><span>٥</span><span>٠</span></div>
            <div className="chart-plot">
              <div className="chart-grid-lines"><i /><i /><i /><i /><i /></div>
              <div className="bar-set">{chartBars.map((bar) => <div className="bar-group" key={bar.label}><div className="bars"><span style={{ height: `${(bar.cases / chartMax) * 100}%` }} /><span style={{ height: `${(bar.sessions / chartMax) * 100}%` }} /></div><small>{bar.label}</small></div>)}</div>
            </div>
          </div>
          <div className="chart-legend"><span><i className="legend-current" />القضايا المسجلة</span><span><i className="legend-previous" />الجلسات المجدولة</span><span className="chart-period">آخر ٦ أشهر <ChevronDown size={13} /></span></div>
        </article>

        <article className="panel hearings-panel">
          <div className="panel-heading">
            <div><span className="section-kicker">الأجندة القادمة</span><h2>الجلسات المقبلة</h2></div>
            <button type="button" className="icon-button subtle-button" onClick={() => onNavigate('sessions')} aria-label="عرض كل الجلسات"><ArrowLeft size={17} /></button>
          </div>
          <div className="hearing-list">
            {sessions.slice(0, 4).map((session, index) => (
              <button className="hearing-row" type="button" key={session.id} onClick={() => onSelect(session.caseId)}>
                <div className="hearing-date"><strong>{new Intl.DateTimeFormat('ar-YE', { day: 'numeric' }).format(new Date(`${session.date}T12:00:00`))}</strong><span>{new Intl.DateTimeFormat('ar-YE', { month: 'short' }).format(new Date(`${session.date}T12:00:00`))}</span></div>
                <div className="hearing-info"><strong>{session.subject}</strong><span>{session.room}</span><small><Clock3 size={12} />{session.time}</small></div>
                <span className={`hearing-index index-${index + 1}`}>٠{formatNumber(index + 1)}</span>
              </button>
            ))}
          </div>
          <button type="button" className="full-link" onClick={() => onNavigate('sessions')}>فتح جدول الجلسات <ArrowLeft size={15} /></button>
        </article>
      </section>

      <section className="panel latest-panel">
        <div className="panel-heading latest-heading">
          <div><span className="section-kicker">آخر التحديثات</span><h2>القضايا التي تحتاج انتباهك</h2></div>
          <button type="button" className="text-button" onClick={() => onNavigate('cases')}>كل القضايا <ArrowLeft size={15} /></button>
        </div>
        <div className="latest-list">
          {cases.filter((item) => item.status === 'للحكم' || item.status === 'مؤجلة').slice(0, 3).map((item) => (
            <button type="button" className="latest-row" key={item.id} onClick={() => onSelect(item.id)}>
              <span className="case-type-mark"><FileText size={17} /></span>
              <span className="latest-case"><strong>{item.subject}</strong><small>{item.id} <i>·</i> {item.court}</small></span>
              <span className={`status-pill status-${item.status === 'للحكم' ? 'judgment' : 'postponed'}`}>{item.status}</span>
              <span className="latest-date">{formatDate(item.session)}</span>
              <ChevronLeft size={16} className="latest-arrow" />
            </button>
          ))}
          {cases.filter((item) => item.status === 'للحكم' || item.status === 'مؤجلة').length === 0 && <p className="empty-inline">لا توجد قضايا تتطلب متابعة حالياً.</p>}
        </div>
      </section>
    </>
  )
}

function CasesPage({ cases, search, setSearch, statusFilter, setStatusFilter, caseSort, setCaseSort, workflowStages, savedQueries, activeQueryId, onApplyQuery, customFields, visibleColumns, onSelect }) {
  function renderColumn(item, column) {
    if (column === 'رقم القضية') return <td key={column}><span className="case-number">{item.id}</span><small className="cell-subtext">{item.level} · {item.type}</small></td>
    if (column === 'الموضوع') return <td key={column}><strong className="subject-cell">{item.subject}</strong><small className="cell-subtext">{item.plaintiff} ضد {item.defendant}</small></td>
    if (column === 'المحكمة') return <td key={column}>{item.court}<small className="cell-subtext">{item.room}</small></td>
    if (column === 'الحالة') return <td key={column}><span className={`status-pill ${item.status === 'مكتملة' ? 'status-complete' : item.status === 'مؤجلة' ? 'status-postponed' : item.status === 'للحكم' ? 'status-judgment' : 'status-active'}`}>{item.status}</span></td>
    if (column === 'الجلسة القادمة') return <td key={column}>{formatDate(item.session)}</td>
    if (column === 'حائز الملف') return <td key={column}><span className={`custody-badge ${item.fileHolder === 'القاضي' ? 'with-judge' : 'with-clerk'}`}>{item.fileHolder || 'أمين السر'}</span></td>
    if (column === 'آخر نقل للملف') return <td key={column}>{formatDateTime(item.fileMovements?.[0]?.movedAt)}</td>
    if (column === 'المدعي') return <td key={column}>{item.plaintiff}</td>
    if (column === 'المدعى عليه') return <td key={column}>{item.defendant}</td>
    if (column === 'نوع القضية') return <td key={column}>{item.type}</td>
    if (column === 'الدائرة') return <td key={column}>{item.room}</td>
    if (customFields.includes(column)) return <td key={column}>{item.customData?.[column] || '—'}</td>
    return null
  }

  return (
    <section className="panel register-panel">
      <div className="register-toolbar">
        <div className="record-count"><strong>{formatNumber(cases.length)}</strong><span>قضية في السجل</span></div>
        <div className="table-tools">
          <label className="table-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث في السجل" /></label>
          <label className="select-tool"><SlidersHorizontal size={15} /><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="تصفية حسب مسار القضية"><option value="الكل">كل المسارات</option>{workflowStages.map((stage) => <option key={stage}>{stage}</option>)}</select><ChevronDown size={13} /></label>
          <label className="select-tool sort-tool"><ArrowUpDown size={14} /><select value={caseSort} onChange={(event) => setCaseSort(event.target.value)} aria-label="ترتيب القضايا"><option value="session">موعد الجلسة</option><option value="caseNumber">رقم القضية</option><option value="subject">الموضوع</option></select><ChevronDown size={13} /></label>
          <label className="select-tool query-tool"><FileText size={14} /><select value={activeQueryId} aria-label="تطبيق استعلام محفوظ" onChange={(event) => onApplyQuery(event.target.value)}><option value="">استعلام محفوظ</option>{savedQueries.map((query) => <option key={query.id} value={query.id}>{query.name}</option>)}</select><ChevronDown size={13} /></label>
        </div>
      </div>
      <div className="table-scroll">
        <table className="cases-table">
          <thead><tr>{visibleColumns.map((column) => <th key={column}>{column}</th>)}<th aria-label="إجراءات" /></tr></thead>
          <tbody>
            {cases.map((item) => <tr key={item.id} onClick={() => onSelect(item.id)}>
              {visibleColumns.map((column) => renderColumn(item, column))}
              <td><button type="button" className="row-more" aria-label={`تفاصيل ${item.id}`} onClick={(event) => { event.stopPropagation(); onSelect(item.id) }}><MoreHorizontal size={18} /></button></td>
            </tr>)}
            {cases.length === 0 && <tr><td className="empty-table" colSpan={visibleColumns.length + 1}>لا توجد نتائج مطابقة. جرّب تغيير عبارة البحث أو التصفية.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="table-foot"><span>عرض {formatNumber(cases.length)} من القضايا</span><div className="pagination"><button type="button" disabled aria-label="الصفحة السابقة"><ChevronRight size={15} /></button><span>١</span><button type="button" aria-label="الصفحة التالية"><ChevronLeft size={15} /></button></div></div>
    </section>
  )
}

function SessionsPage({ sessions, onSelect, onSchedule, isClerk }) {
  const sorted = [...sessions].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
  return (
    <>
      <section className="calendar-strip">
        <div className="calendar-month"><span className="section-kicker">التقويم القضائي</span><strong>ديسمبر <span>٢٠٢٦</span></strong></div>
        {['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'].map((day, index) => (
          <div className={`calendar-day ${index === 2 ? 'selected-day' : ''}`} key={day}><span>{day}</span><strong>{formatNumber(index + 1)}</strong><i className={index === 3 || index === 4 ? 'has-session' : ''} /></div>
        ))}
        <button type="button" className="calendar-arrow" aria-label="الأسبوع التالي"><ChevronLeft size={17} /></button>
      </section>
      <section className="panel sessions-panel">
        <div className="panel-heading"><div><span className="section-kicker">مواعيد المحكمة</span><h2>الأسبوع الحالي <span className="muted-inline">· ١ – ٧ ديسمبر</span></h2></div><span className="session-total"><CalendarDays size={15} />{formatNumber(sessions.length)} جلسات مجدولة</span></div>
        <div className="session-list">
          {sorted.map((session) => <button type="button" className="session-row" key={session.id} onClick={() => onSelect(session.caseId)}>
            <div className="session-time"><strong>{session.time}</strong><span>{formatDate(session.date)}</span></div>
            <div className="session-line"><i /></div>
            <div className="session-main"><div className="session-main-top"><strong>{session.subject}</strong><span className={`status-pill ${session.status === 'للحكم' ? 'status-judgment' : 'status-active'}`}>{session.status}</span></div><span>{session.caseId} <i>·</i> {session.court}</span><small><UsersRound size={13} />{session.room}</small></div>
            <ChevronLeft size={17} className="session-chevron" />
          </button>)}
          {sorted.length === 0 && <div className="empty-state"><CalendarDays size={28} /><strong>لا توجد جلسات مجدولة</strong><span>أضف موعداً جديداً لبدء تنظيم الأجندة.</span>{isClerk && <button type="button" className="button-secondary" onClick={onSchedule}><Plus size={15} />جدولة جلسة</button>}</div>}
        </div>
      </section>
    </>
  )
}

function LocationsPage({ cases, holderFilter, setHolderFilter, locationSort, setLocationSort, onMove, onSelect }) {
  const [drafts, setDrafts] = useState({})
  const orderedCases = cases
    .filter((item) => holderFilter === 'الكل' || (item.fileHolder || (item.status === 'للحكم' ? 'القاضي' : 'أمين السر')) === holderFilter)
    .sort((first, second) => {
      const firstMoved = new Date(first.fileMovements?.[0]?.movedAt || 0).getTime()
      const secondMoved = new Date(second.fileMovements?.[0]?.movedAt || 0).getTime()
      return locationSort === 'latest' ? secondMoved - firstMoved : firstMoved - secondMoved
    })
  return (
    <>
      <section className="location-summary"><FileArchive size={20} /><div><strong>حيازة ملف القضية</strong><span>تُسجّل الحيازة لدى أمين السر أو القاضي فقط، ويُحفظ تاريخ كل تسليم.</span></div><span className="location-total">{formatNumber(orderedCases.length)} ملفات</span></section>
      <section className="panel location-panel">
        <div className="panel-heading"><div><span className="section-kicker">سجل التداول</span><h2>حيازة الملفات</h2></div><div className="location-tools"><label className="select-tool"><span>الحائز</span><select value={holderFilter} onChange={(event) => setHolderFilter(event.target.value)} aria-label="تصفية حسب حائز الملف"><option value="الكل">الكل</option><option value="أمين السر">أمين السر</option><option value="القاضي">القاضي</option></select><ChevronDown size={13} /></label><label className="select-tool"><Clock3 size={14} /><select value={locationSort} onChange={(event) => setLocationSort(event.target.value)} aria-label="ترتيب حركات الملفات"><option value="latest">الأحدث نقلاً</option><option value="oldest">الأقدم نقلاً</option></select><ChevronDown size={13} /></label></div></div>
        <div className="location-list">
          {orderedCases.map((item, index) => {
            const holder = item.fileHolder || (item.status === 'للحكم' ? 'القاضي' : 'أمين السر')
            const latestMovement = item.fileMovements?.[0]
            const nextHolder = drafts[item.id] ?? holder
            return <div className="location-row custody-row" key={item.id}>
              <div className="archive-index">{String(index + 1).padStart(2, '0')}</div>
              <div className="location-case"><button type="button" onClick={() => onSelect(item.id)}>{item.subject}</button><span>{item.id} <i>·</i> {item.court}</span></div>
              <div className="custody-current"><span className={`custody-badge ${holder === 'القاضي' ? 'with-judge' : 'with-clerk'}`}><UserRound size={14} />لدى {holder}</span><small>آخر نقل: {formatDateTime(latestMovement?.movedAt)}</small></div>
              <div className="location-edit-control"><select className="location-select" value={nextHolder} aria-label={`تحديد مستلم الملف ${item.id}`} onChange={(event) => setDrafts((values) => ({ ...values, [item.id]: event.target.value }))}><option value="أمين السر">أمين السر</option><option value="القاضي">القاضي</option></select><button type="button" className="icon-button save-location" title="تسجيل نقل الملف" aria-label={`تسجيل نقل الملف ${item.id}`} disabled={nextHolder === holder} onClick={() => onMove(item.id, nextHolder)}><ArrowLeft size={15} /></button></div>
            </div>
          })}
          {orderedCases.length === 0 && <div className="empty-state"><FileArchive size={28} /><strong>لا توجد ملفات مطابقة</strong></div>}
        </div>
      </section>
    </>
  )
}

function ReportsPage({ cases, sessions, courts, reportOptions, workflowStages, reportFilter, setReportFilter, onExport }) {
  const reportCases = cases.filter((item) => reportFilter === 'كل المحاكم' || item.court.includes(reportFilter))
  const categories = [...new Set(reportCases.map((item) => item.type))].map((type) => ({ type, count: reportCases.filter((item) => item.type === type).length }))
  const reportRows = (name) => {
    if (name.includes('جلس') || name.includes('دائر')) {
      const filteredSessions = sessions.filter((item) => reportFilter === 'كل المحاكم' || item.court.includes(reportFilter))
      return [...new Set(filteredSessions.map((item) => item.room))].map((room) => ({ label: room, count: filteredSessions.filter((item) => item.room === room).length }))
    }
    if (name.includes('نوع')) return categories.map((item) => ({ label: item.type, count: item.count }))
    if (name.includes('ملف') || name.includes('تنقل')) return ['أمين السر', 'القاضي'].map((holder) => ({ label: `لدى ${holder}`, count: reportCases.filter((item) => (item.fileHolder || 'أمين السر') === holder).length }))
    return workflowStages.map((status) => ({ label: status, count: reportCases.filter((item) => item.status === status).length }))
  }
  const latestMovements = reportCases.flatMap((item) => (item.fileMovements ?? []).map((movement) => ({ ...movement, caseId: item.id, subject: item.subject })))
    .sort((first, second) => second.movedAt.localeCompare(first.movedAt))
    .slice(0, 5)
  return (
    <>
      <section className="report-toolbar"><div><span className="section-kicker">تقارير المحكمة</span><strong>ملخص الأداء للفترة الحالية</strong></div><div className="report-actions"><label className="select-tool"><select value={reportFilter} onChange={(event) => setReportFilter(event.target.value)} aria-label="تصفية المحكمة"><option value="كل المحاكم">كل المحاكم</option>{[...new Set([...courts, ...cases.map((item) => item.court)])].map((court) => <option key={court} value={court}>{court}</option>)}</select><ChevronDown size={13} /></label><button type="button" className="button-secondary" onClick={onExport}><ArrowDownToLine size={16} />تصدير CSV</button></div></section>
      <section className="report-metrics"><div><span>القضايا المسجلة</span><strong>{formatNumber(reportCases.length)}</strong><small><i className="metric-up" />ضمن الفلتر الحالي</small></div><div><span>الجلسات المجدولة</span><strong>{formatNumber(sessions.filter((item) => reportFilter === 'كل المحاكم' || item.court.includes(reportFilter)).length)}</strong><small>ضمن الأجندة الحالية</small></div><div><span>القضايا المكتملة</span><strong>{formatNumber(reportCases.filter((item) => item.status === 'مكتملة').length)}</strong><small>مغلقة في السجل</small></div><div><span>متوسط الجلسات</span><strong>{formatNumber(reportCases.length ? (sessions.length / reportCases.length).toFixed(1) : 0)}</strong><small>لكل قضية معروضة</small></div></section>
      <section className="reports-grid">
        {reportOptions.map((reportName, reportIndex) => {
          const movementReport = reportName.includes('ملف') || reportName.includes('تنقل')
          const rows = reportRows(reportName)
          const rowMax = Math.max(...rows.map((item) => item.count), 1)
          return <article className="panel report-chart-panel" key={`${reportName}-${reportIndex}`}><div className="panel-heading"><div><span className="section-kicker">تقرير مخصص</span><h2>{reportName}</h2></div>{movementReport ? <FileArchive size={17} className="muted-icon" /> : <Activity size={17} className="muted-icon" />}</div>
            {movementReport ? <div className="report-movement-list">{latestMovements.map((movement, index) => <div className="report-movement-row" key={`${movement.caseId}-${movement.movedAt}-${index}`}><span className="report-movement-dot" /><span><strong>{movement.subject}</strong><small>{movement.caseId} · {movement.from ? `${movement.from} ← ${movement.holder}` : `لدى ${movement.holder}`}</small></span><time>{formatDateTime(movement.movedAt)}</time></div>)}{latestMovements.length === 0 && <p className="empty-inline">لا توجد حركات ملفات مسجلة.</p>}</div> : <div className="category-bars">{rows.map((item, index) => <div className="category-row" key={item.label}><div className="category-label"><span className={`category-dot category-${index + 1}`} />{item.label}<strong>{formatNumber(item.count)}</strong></div><div className="category-track"><i className={`category-fill fill-${index + 1}`} style={{ width: `${(item.count / rowMax) * 100}%` }} /></div></div>)}</div>}
          </article>
        })}
        {reportOptions.length === 0 && <div className="empty-state"><FileText size={28} /><strong>لا توجد قوالب تقارير مفعّلة</strong></div>}
      </section>
      <section className="panel report-footer-panel"><div><FileText size={18} /><span><strong>تقرير سجل القضايا</strong><small>يشمل أرقام القضايا وحالتها وحائز الملف.</small></span></div><button type="button" className="text-button" onClick={onExport}>تنزيل التقرير <ArrowDownToLine size={15} /></button></section>
    </>
  )
}

function UserManagement({ notify }) {
  const [users, setUsers] = useState([])
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState('clerk')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  async function refreshUsers() {
    setLoading(true)
    try {
      const result = await listUsers()
      setUsers(result.users)
    } catch (error) {
      notify(error.message || 'تعذر تحميل المستخدمين')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { refreshUsers() }, [])

  async function submit(event) {
    event.preventDefault()
    if (username.trim().length < 3) {
      notify('اسم المستخدم يجب أن يكون 3 أحرف على الأقل')
      return
    }
    if (password.length < 4) {
      notify('كلمة المرور يجب أن تكون 4 أحرف على الأقل')
      return
    }
    setSubmitting(true)
    try {
      await createUser(username.trim(), password, role)
      setUsername('')
      setPassword('')
      setRole('clerk')
      notify('تمت إضافة المستخدم بنجاح')
      await refreshUsers()
    } catch (error) {
      notify(error.message || 'تعذر إضافة المستخدم')
    } finally {
      setSubmitting(false)
    }
  }

  async function changeUser(id, changes) {
    setUsers((items) => items.map((item) => item.id === id ? { ...item, ...changes } : item))
    try {
      await updateUser(id, changes)
      await refreshUsers()
      notify(changes.role ? 'تم تحديث دور المستخدم' : 'تم تحديث حالة المستخدم')
    } catch (error) {
      await refreshUsers()
      notify(error.message || 'تعذر تحديث المستخدم')
    }
  }

  async function removeUser(id, name) {
    if (!window.confirm(`حذف حساب المستخدم ${name}؟`)) return
    try {
      await deleteUser(id)
      await refreshUsers()
      notify('تم حذف المستخدم')
    } catch (error) {
      notify(error.message || 'تعذر حذف المستخدم')
    }
  }

  return (
    <div className="setting-content user-management">
      <div className="setting-intro"><strong>المستخدمون والصلاحيات</strong><span>أضف حسابات أمين السر والقضاة وحدد حالة كل حساب.</span><button type="button" className="button-secondary" onClick={refreshUsers} disabled={loading}>تحديث المستخدمين</button></div>
      <form className="user-create-form" onSubmit={submit}>
        <label><span>اسم المستخدم</span><input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" placeholder="اسم الحساب" required /></label>
        <label><span>كلمة المرور</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={4} placeholder="4 أحرف على الأقل" required /></label>
        <label><span>الدور</span><select value={role} onChange={(event) => setRole(event.target.value)}><option value="clerk">أمين سر</option><option value="judge">قاضٍ</option><option value="admin">مدير نظام</option></select></label>
        <button type="submit" className="button-primary" disabled={submitting}><Plus size={15} />{submitting ? 'جارٍ الإضافة...' : 'إضافة مستخدم'}</button>
      </form>
      {loading ? <p className="empty-inline">جارٍ تحميل المستخدمين...</p> : (
        <div className="user-list">
          {users.map((user) => (
            <div className="user-row" key={user.id}>
              <span className="user-avatar"><UserRound size={16} /></span>
              <div className="user-name"><strong>{user.username}</strong><small>{user.role === 'admin' ? 'مدير النظام' : user.role === 'judge' ? 'قاضٍ' : 'أمين سر'}</small></div>
              <label className="user-role-select"><span>الدور</span><select value={user.role} onChange={(event) => changeUser(user.id, { role: event.target.value })}><option value="admin">مدير</option><option value="clerk">أمين سر</option><option value="judge">قاضٍ</option></select></label>
              <label className="user-active"><input type="checkbox" checked={Boolean(user.active)} onChange={(event) => changeUser(user.id, { active: event.target.checked })} /><span>{user.active ? 'نشط' : 'متوقف'}</span></label>
              <button type="button" className="icon-button user-delete" aria-label={`حذف ${user.username}`} title="حذف المستخدم" onClick={() => removeUser(user.id, user.username)}><Trash2 size={15} /></button>
            </div>
          ))}
          {users.length === 0 && <p className="empty-inline">لا يوجد مستخدمون مسجلون.</p>}
        </div>
      )}
    </div>
  )
}

function SettingsPage(props) {
  const tabs = ['المستخدمون', 'الحقول', 'الواجهات', 'الاستعلامات', 'المحاكم', 'الأقسام', 'أنواع القضايا', 'مسارات القضية', 'التقارير', 'البيانات', 'الخادم']
  const {
    settingsTab, setSettingsTab, customFields, setCustomFields, visibleColumns, setVisibleColumns,
    savedQueries, setSavedQueries, courts, setCourts, departments, setDepartments,
    workflowStages, setWorkflowStages, caseTypes, setCaseTypes, reportOptions, setReportOptions, defaultPage, setDefaultPage,
    caseCount, sessionCount, onExportBackup, onImportBackup, notify, serverEndpoint, localMode, onSaveServerEndpoint,
  } = props
  const viewOptions = [...new Set([...allCaseColumns, ...customFields])]

  return (
    <div className="admin-layout">
      <aside className="admin-rail"><div className="admin-rail-mark"><Settings2 size={20} /></div><strong>تهيئة النظام</strong><span>أدوات تخصيص السجلات ومخرجات العمل.</span><div className="admin-access"><ShieldCheck size={16} /><span>تعديل الإعدادات<br /><strong>متاح لأمين السر</strong></span></div></aside>
      <section className="panel admin-panel">
        <div className="admin-panel-head"><div><span className="section-kicker">إعدادات مساحة العمل</span><h2>تخصيص النظام</h2></div><span className="saved-mark"><Check size={14} />يحفظ تلقائياً</span></div>
        <div className="settings-tabs" role="tablist" aria-label="أقسام الإعدادات">{tabs.map((tab) => <button type="button" role="tab" aria-selected={settingsTab === tab} className={settingsTab === tab ? 'selected' : ''} key={tab} onClick={() => setSettingsTab(tab)}>{tab}</button>)}</div>
        {settingsTab === 'المستخدمون' && <UserManagement notify={notify} />}
        {settingsTab === 'الحقول' && <SettingList title="حقول إضافية للقضية" description="تظهر الحقول التي تضيفها في نموذج القيد وتفاصيل القضية وخيارات أعمدة السجل." items={customFields} setItems={setCustomFields} placeholder="مثال: رقم الوارد" buttonLabel="إضافة حقل" notify={notify} />}
        {settingsTab === 'الواجهات' && <div className="setting-content"><div className="setting-intro"><strong>تكوين واجهة العمل</strong><span>اختيار صفحة البداية وأعمدة سجل القضايا.</span></div><label className="default-page-setting"><span>الصفحة الافتراضية عند الدخول</span><select value={defaultPage} onChange={(event) => { setDefaultPage(event.target.value); notify('سيظهر التغيير عند الدخول التالي') }}>{Object.entries(pageTitles).filter(([id]) => id !== 'settings').map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></label><div className="setting-intro view-intro"><strong>أعمدة سجل القضايا</strong><span>يمكن إضافة حقول القضية المخصصة إلى الجدول.</span></div><div className="check-grid">{viewOptions.map((item) => <label key={item}><input type="checkbox" checked={visibleColumns.includes(item)} onChange={(event) => setVisibleColumns(event.target.checked ? [...visibleColumns, item] : visibleColumns.filter((column) => column !== item))} /><span>{item}</span></label>)}</div><div className="setting-tip"><SlidersHorizontal size={15} />تُحفظ التغييرات وتظهر في السجل مباشرة.</div></div>}
        {settingsTab === 'الاستعلامات' && <QuerySettings queries={savedQueries} setQueries={setSavedQueries} workflowStages={workflowStages} notify={notify} />}
        {settingsTab === 'المحاكم' && <SettingList title="المحاكم" description="تظهر المحاكم المسجلة في نماذج القيد وفلاتر التقارير." items={courts} setItems={setCourts} minItems={1} placeholder="اسم المحكمة" buttonLabel="إضافة محكمة" notify={notify} />}
        {settingsTab === 'الأقسام' && <SettingList title="الدوائر والشعب" description="تظهر الأقسام المسجلة عند قيد القضية." items={departments} setItems={setDepartments} minItems={1} placeholder="اسم الدائرة أو الشعبة" buttonLabel="إضافة قسم" notify={notify} />}
        {settingsTab === 'أنواع القضايا' && <SettingList title="أنواع القضايا" description="تُستخدم في نموذج القيد والبحث والتقارير." items={caseTypes} setItems={setCaseTypes} minItems={1} placeholder="نوع القضية" buttonLabel="إضافة نوع" notify={notify} />}
        {settingsTab === 'مسارات القضية' && <SettingList title="مسارات القضية" description="تظهر المسارات هنا وفي بطاقة القضية وفلاتر السجل والتقارير." items={workflowStages} setItems={setWorkflowStages} minItems={1} protectedItems={props.workflowInUse} placeholder="اسم المسار" buttonLabel="إضافة مسار" notify={notify} />}
        {settingsTab === 'التقارير' && <SettingList title="قوالب التقارير" description="أدر أسماء التقارير المتاحة في لوحة التقارير." items={reportOptions} setItems={setReportOptions} placeholder="اسم التقرير" buttonLabel="إضافة تقرير" notify={notify} />}
        {settingsTab === 'البيانات' && <BackupSettings caseCount={caseCount} sessionCount={sessionCount} onExport={onExportBackup} onImport={onImportBackup} />}
        {settingsTab === 'الخادم' && <ServerSettings endpoint={serverEndpoint} localMode={localMode} onSave={onSaveServerEndpoint} />}
        <div className="permission-note"><ShieldCheck size={16} /><span><strong>نطاق الصلاحيات</strong> أمين السر يدير القيد والمواعيد والإعدادات، ويمكن لأمين السر والقاضي تسجيل نقل الملف بينهما.</span></div>
      </section>
    </div>
  )
}

function ServerSettings({ endpoint, localMode, onSave }) {
  const [value, setValue] = useState(endpoint)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    setError('')
    try {
      await onSave(value)
    } catch (saveError) {
      setError(saveError.message)
    }
  }

  return (
    <div className="setting-content">
      <div className="setting-intro"><strong>قاعدة البيانات والاتصال</strong><span>{localMode ? 'التطبيق يعمل بقاعدة SQLite المحلية داخل مساحة التطبيق.' : 'التطبيق متصل بخادم خارجي، وتُحفظ نسخة العمل محلياً على هذا الجهاز.'}</span></div>
      <form className="setting-add-form" onSubmit={submit}>
        <label>عنوان API للخادم<input type="text" dir="ltr" value={value} onChange={(event) => setValue(event.target.value)} placeholder="https://server.example/api" autoComplete="url" /></label>
        <button type="submit" className="button-secondary"><Server size={15} />حفظ العنوان</button>
      </form>
      <p className="setting-tip"><HardDrive size={15} />اترك العنوان فارغاً للعمل محلياً. عند استخدام خادم خارجي، أدخل عنوان HTTPS ينتهي بـ /api؛ حسابات الخادم منفصلة عن الحسابات المحلية.</p>
      {error && <p className="login-error" role="alert">{error}</p>}
    </div>
  )
}

function SettingList({ title, description, items, setItems, minItems = 0, protectedItems = [], placeholder, buttonLabel, notify }) {
  const [value, setValue] = useState('')
  const [editingIndex, setEditingIndex] = useState(null)
  const [editValue, setEditValue] = useState('')

  function addItem(event) {
    event.preventDefault()
    const clean = value.trim()
    if (!clean) {
      notify('أدخل اسم العنصر أولاً')
      return
    }
    if (items.includes(clean)) {
      notify('هذا العنصر موجود بالفعل')
      return
    }
    setItems([...items, clean])
    setValue('')
    notify('تمت الإضافة وسيتم الحفظ للمزامنة')
  }

  function saveEdit(index) {
    const clean = editValue.trim()
    if (!clean) {
      notify('لا يمكن ترك الاسم فارغًا')
      return
    }
    if (items.includes(clean) && items[index] !== clean) {
      notify('هذا الاسم موجود بالفعل')
      return
    }
    setItems(items.map((item, itemIndex) => itemIndex === index ? clean : item))
    setEditingIndex(null)
    setEditValue('')
    notify('تم تحديث العنصر')
  }

  return <div className="setting-content"><div className="setting-intro"><strong>{title}</strong><span>{description}</span></div><form className="setting-add-form" onSubmit={addItem}><input value={value} onChange={(event) => setValue(event.target.value)} placeholder={placeholder} /><button type="submit" className="button-secondary"><Plus size={15} />{buttonLabel}</button></form><div className="setting-items">{items.map((item, index) => { const inUse = protectedItems.includes(item); const cannotDelete = items.length <= minItems || inUse; return <div className="setting-item" key={`${item}-${index}`}>{editingIndex === index ? <input className="setting-edit-input" value={editValue} onChange={(event) => setEditValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); saveEdit(index) } }} aria-label={`تعديل ${item}`} /> : <span><i /><strong>{item}{inUse && <small className="setting-item-note">قيد الاستخدام</small>}</strong></span>}{editingIndex === index ? <button type="button" className="icon-button edit-setting" aria-label="حفظ التعديل" onClick={() => saveEdit(index)}><Check size={14} /></button> : <button type="button" className="icon-button edit-setting" aria-label={`تعديل ${item}`} title={inUse ? 'لا يمكن تغيير مسار مستخدم في قضايا' : `تعديل ${item}`} disabled={inUse} onClick={() => { setEditingIndex(index); setEditValue(item) }}><Pencil size={13} /></button>}<button type="button" className="icon-button remove-setting" aria-label={`حذف ${item}`} title={inUse ? 'لا يمكن حذف مسار مستخدم في قضايا' : items.length <= minItems ? 'يجب إبقاء عنصر واحد على الأقل' : `حذف ${item}`} disabled={cannotDelete} onClick={() => { if (cannotDelete) return; setItems(items.filter((_, itemIndex) => itemIndex !== index)); setEditingIndex(null); notify('تم حذف العنصر') }}><X size={14} /></button></div>})}{items.length === 0 && <p className="empty-inline">لا توجد عناصر مضافة.</p>}</div></div>
}

function QuerySettings({ queries, setQueries, workflowStages, notify }) {
  const [name, setName] = useState('')
  const [term, setTerm] = useState('')
  const [status, setStatus] = useState('الكل')
  const [sort, setSort] = useState('session')
  const [editingId, setEditingId] = useState('')

  function saveQuery(event) {
    event.preventDefault()
    const cleanName = name.trim()
    if (!cleanName) return
    const query = { id: editingId || `query-${Date.now()}`, name: cleanName, term: term.trim(), status, sort }
    setQueries((items) => editingId ? items.map((item) => item.id === editingId ? query : item) : [...items, query])
    setName('')
    setTerm('')
    setStatus('الكل')
    setSort('session')
    setEditingId('')
    notify(editingId ? 'تم تحديث الاستعلام' : 'تم حفظ الاستعلام')
  }

  function editQuery(query) {
    setEditingId(query.id)
    setName(query.name)
    setTerm(query.term)
    setStatus(query.status)
    setSort(query.sort)
  }

  return <div className="setting-content"><div className="setting-intro"><strong>استعلامات قابلة للتطبيق</strong><span>احفظ عبارة البحث والحالة والترتيب، ثم اخترها مباشرة من سجل القضايا.</span></div><form className="query-builder" onSubmit={saveQuery}><label>اسم الاستعلام<input value={name} onChange={(event) => setName(event.target.value)} placeholder="مثال: القضايا المؤجلة" required /></label><label>عبارة البحث<input value={term} onChange={(event) => setTerm(event.target.value)} placeholder="اسم طرف أو موضوع" /></label><label>الحالة<select value={status} onChange={(event) => setStatus(event.target.value)}><option>الكل</option>{workflowStages.map((stage) => <option key={stage}>{stage}</option>)}</select></label><label>الترتيب<select value={sort} onChange={(event) => setSort(event.target.value)}><option value="session">موعد الجلسة</option><option value="caseNumber">رقم القضية</option><option value="subject">الموضوع</option></select></label><div className="query-builder-actions"><button type="submit" className="button-secondary"><Check size={14} />{editingId ? 'حفظ التعديل' : 'حفظ الاستعلام'}</button>{editingId && <button type="button" className="button-plain" onClick={() => { setEditingId(''); setName(''); setTerm('') }}>إلغاء</button>}</div></form><div className="setting-items">{queries.map((query) => <div className="setting-item query-setting-item" key={query.id}><span><i /><strong>{query.name}<small>{query.status} · {query.term || 'كل العبارات'} · {query.sort === 'session' ? 'موعد الجلسة' : query.sort === 'caseNumber' ? 'رقم القضية' : 'الموضوع'}</small></strong></span><button type="button" className="icon-button edit-setting" aria-label={`تعديل ${query.name}`} onClick={() => editQuery(query)}><Pencil size={13} /></button><button type="button" className="icon-button remove-setting" aria-label={`حذف ${query.name}`} onClick={() => { setQueries((items) => items.filter((item) => item.id !== query.id)); if (editingId === query.id) setEditingId(''); notify('تم حذف الاستعلام') }}><X size={14} /></button></div>)}</div></div>
}

function BackupSettings({ caseCount, sessionCount, onExport, onImport }) {
  const fileInput = useRef(null)
  return <div className="setting-content backup-content"><div className="setting-intro"><strong>نسخة بيانات النظام</strong><span>صدّر نسخة JSON تشمل القضايا والجلسات والحقول والمحاكم والاستعلامات والإعدادات.</span></div><div className="backup-stats"><div><strong>{formatNumber(caseCount)}</strong><span>قضايا</span></div><div><strong>{formatNumber(sessionCount)}</strong><span>جلسات</span></div><span className="saved-mark"><Check size={14} />الحفظ في هذا المتصفح</span></div><div className="backup-actions"><button type="button" className="button-secondary" onClick={onExport}><ArrowDownToLine size={15} />تنزيل نسخة احتياطية</button><button type="button" className="button-secondary" onClick={() => fileInput.current?.click()}><FileArchive size={15} />استعادة من ملف</button><input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) onImport(file); event.target.value = '' }} /></div><p className="backup-warning"><ShieldCheck size={14} />الاستعادة تستبدل بيانات هذا المتصفح ببيانات الملف المحدد.</p></div>
}

function CaseDrawer({ item, role, workflowStages, onClose, onUpdate, onMove, onWorkflowChange, onEdit, onNotify }) {
  const [ruling, setRuling] = useState('')
  const isClerk = role === 'clerk'
  const canManageCases = isClerk || role === 'admin'
  const isJudge = role === 'judge'
  const fileHolder = item.fileHolder || (item.status === 'للحكم' ? 'القاضي' : 'أمين السر')
  const [nextHolder, setNextHolder] = useState(fileHolder)
  const fileMovements = item.fileMovements ?? []

  return (
    <div className="drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <aside className="case-drawer" role="dialog" aria-modal="true" aria-label="تفاصيل القضية">
        <div className="drawer-print-header"><div className="print-report-brand"><span className="brand-mark"><Scale size={19} /></span><span><strong>نظام إدارة القضايا</strong><small>الجمهورية اليمنية · محكمة غرب الأمانة</small></span></div><div><strong>تقرير ملف القضية</strong><span>{item.id} · {item.court}</span></div></div>
        <div className="drawer-top"><span><FileText size={16} /> ملف القضية</span><div className="drawer-top-actions">{canManageCases && <button type="button" className="icon-button" onClick={onEdit} aria-label="تعديل بيانات القضية" title="تعديل بيانات القضية"><Pencil size={15} /></button>}<button type="button" className="icon-button" onClick={onClose} aria-label="إغلاق"><X size={18} /></button></div></div>
        <div className="drawer-scroll">
          <span className="drawer-case-number">{item.id}</span>
          <h2>{item.subject}</h2>
          <div className="drawer-badges"><span className={`status-pill ${item.status === 'مكتملة' ? 'status-complete' : item.status === 'مؤجلة' ? 'status-postponed' : item.status === 'للحكم' ? 'status-judgment' : 'status-active'}`}>{item.status}</span><span>{item.type}</span><span>{item.level}</span></div>
          <div className="drawer-divider" />
          <section className="drawer-section workflow-stage-editor"><div className="drawer-section-title"><h3>مسار القضية الحالي</h3><Activity size={15} /></div><label className="workflow-stage-select"><span>تحديث المسار</span><select value={item.status} onChange={(event) => onWorkflowChange(item.id, event.target.value)}>{[...new Set([item.status, ...workflowStages])].map((stage) => <option key={stage}>{stage}</option>)}</select></label><small className="workflow-stage-note">يُسجل كل تغيير بتاريخ ووقت وهوية المستخدم.</small></section>
          <section className="drawer-section"><div className="drawer-section-title"><h3>بيانات القضية</h3><span>{item.court}</span></div><div className="detail-grid"><div><span>المدعي</span><strong>{item.plaintiff}</strong></div><div><span>المدعى عليه</span><strong>{item.defendant}</strong></div><div><span>الدائرة</span><strong>{item.room}</strong></div><div><span>أمين السر</span><strong>{item.clerk}</strong></div><div><span>موعد الجلسة</span><strong>{formatDate(item.session)}</strong></div><div><span>الأولوية</span><strong>{item.priority}</strong></div></div></section>
          <section className="drawer-section location-editor"><div className="drawer-section-title"><h3>حيازة الملف الحالية</h3><span className={`custody-badge ${fileHolder === 'القاضي' ? 'with-judge' : 'with-clerk'}`}><UserRound size={13} />لدى {fileHolder}</span></div><div className="location-edit-row"><select value={nextHolder} onChange={(event) => setNextHolder(event.target.value)} aria-label="تحديد حائز الملف"><option value="أمين السر">أمين السر</option><option value="القاضي">القاضي</option></select><button type="button" className="button-secondary transfer-button" disabled={nextHolder === fileHolder} onClick={() => onMove(item.id, nextHolder)}><ArrowLeft size={14} />تسجيل التسليم</button></div><small className="custody-policy">الحيازة محصورة بين أمين السر والقاضي.</small></section>
          <section className="drawer-section timeline-section file-movement-history"><div className="drawer-section-title"><h3>سجل تنقل الملف</h3><span>{formatNumber(fileMovements.length)} حركات</span></div><div className="timeline">{fileMovements.map((movement, index) => <div className="timeline-entry" key={`${movement.movedAt}-${index}`}><span className={`timeline-marker ${index === 0 ? 'current' : ''}`}><i /></span><div><strong>{movement.from ? `نقل الملف من ${movement.from} إلى ${movement.holder}` : `تسجيل الملف لدى ${movement.holder}`}</strong><span>{formatDateTime(movement.movedAt)} <i>·</i> سجله {movement.by}</span></div></div>)}{fileMovements.length === 0 && <p className="empty-inline">لا توجد حركات مسجلة بعد.</p>}</div></section>
          <section className="drawer-section timeline-section"><div className="drawer-section-title"><h3>مسار القضية</h3><span>{formatNumber(item.history.length)} تحديثات</span></div><div className="timeline">{item.history.map((event, index) => <div className="timeline-entry" key={`${event.recordedAt || event.date}-${event.label}`}><span className={`timeline-marker ${index === 0 ? 'current' : ''}`}><i /></span><div><strong>{event.label}</strong><span>{event.recordedAt ? formatDateTime(event.recordedAt) : event.date} <i>·</i> {event.by}</span></div></div>)}</div></section>
          {isJudge && <section className="drawer-section ruling-section"><div className="drawer-section-title"><h3>تحديث قضائي</h3><Gavel size={16} /></div><form onSubmit={(event) => { event.preventDefault(); if (!ruling.trim()) return; onUpdate(item.id, { status: 'مكتملة' }, `تسجيل الحكم: ${ruling.trim()}`); setRuling(''); onNotify('تم تسجيل الحكم في مسار القضية') }}><label htmlFor="ruling-text">ملخص الحكم أو الإجراء</label><textarea id="ruling-text" value={ruling} onChange={(event) => setRuling(event.target.value)} placeholder="اكتب ملخص الإجراء القضائي..." rows="3" /><button type="submit" className="button-primary" disabled={!ruling.trim()}><Gavel size={15} />تسجيل الإجراء</button></form></section>}
          <div className="drawer-access-note"><ShieldCheck size={15} /><span>يمكن لأمين السر أو القاضي تسجيل تسليم الملف، وتُحفظ كل حركة بتاريخها.</span></div>
        </div>
      </aside>
    </div>
  )
}

function CaseModal({ onClose, onSave, caseTypes, courts, departments, customFields, item }) {
  const [form, setForm] = useState(() => ({
    subject: item?.subject ?? '',
    type: item?.type ?? caseTypes[0] ?? '',
    court: item?.court ?? courts[0] ?? '',
    plaintiff: item?.plaintiff ?? '',
    defendant: item?.defendant ?? '',
    room: item?.room ?? departments[0] ?? '',
    priority: item?.priority ?? 'عادي',
  }))
  const [customData, setCustomData] = useState(item?.customData ?? {})
  const change = (key) => (event) => setForm((value) => ({ ...value, [key]: event.target.value }))
  return <Modal title={item ? 'تعديل بيانات القضية' : 'قيد قضية جديدة'} subtitle={item ? `${item.id} · عدّل البيانات الإدارية.` : 'أدخل البيانات الأولية لفتح ملف القضية.'} onClose={onClose}>
    <form className="modal-form" onSubmit={(event) => { event.preventDefault(); onSave({ ...form, customData }, item?.id) }}>
      <label className="form-wide">موضوع القضية<input required value={form.subject} onChange={change('subject')} placeholder="مثال: مطالبة بمستحقات" /></label>
      <label>نوع القضية<select required value={form.type} onChange={change('type')}>{[...new Set([form.type, ...caseTypes].filter(Boolean))].map((type) => <option key={type}>{type}</option>)}</select></label>
      <label>المحكمة<select required value={form.court} onChange={change('court')}>{[...new Set([form.court, ...courts].filter(Boolean))].map((court) => <option key={court}>{court}</option>)}</select></label>
      <label>المدعي<input required value={form.plaintiff} onChange={change('plaintiff')} placeholder="اسم المدعي" /></label>
      <label>المدعى عليه<input required value={form.defendant} onChange={change('defendant')} placeholder="اسم المدعى عليه" /></label>
      <label>الدائرة<select required value={form.room} onChange={change('room')}>{[...new Set([form.room, ...departments].filter(Boolean))].map((department) => <option key={department}>{department}</option>)}</select></label>
      <label>الأولوية<select value={form.priority} onChange={change('priority')}><option>عادي</option><option>مهم</option><option>عاجل</option></select></label>
      {customFields.map((field) => <label key={field}>{field}<input value={customData[field] ?? ''} onChange={(event) => setCustomData((values) => ({ ...values, [field]: event.target.value }))} placeholder={`أدخل ${field}`} /></label>)}
      <div className="form-hint"><FileArchive size={15} />{item ? 'يبقى سجل حيازة الملف وتنقلاته محفوظاً.' : 'تُسجّل الحيازة الأولية لدى أمين السر.'}</div>
      <div className="modal-actions"><button type="button" className="button-plain" onClick={onClose}>إلغاء</button><button type="submit" className="button-primary">{item ? <Check size={16} /> : <Plus size={16} />}{item ? 'حفظ التعديلات' : 'قيد القضية'}</button></div>
    </form>
  </Modal>
}

function SessionModal({ cases, onClose, onSave }) {
  const [form, setForm] = useState({ caseId: cases[0]?.id ?? '', date: '2026-12-11', time: '09:00' })
  const change = (key) => (event) => setForm((value) => ({ ...value, [key]: event.target.value }))
  return <Modal title="جدولة جلسة" subtitle="اربط الموعد بملف قضية قائم." onClose={onClose}>
    <form className="modal-form" onSubmit={(event) => { event.preventDefault(); onSave(form) }}>
      <label className="form-wide">القضية<select required value={form.caseId} onChange={change('caseId')}>{cases.map((item) => <option key={item.id} value={item.id}>{item.id} · {item.subject}</option>)}</select></label>
      <label>تاريخ الجلسة<input type="date" required value={form.date} onChange={change('date')} /></label>
      <label>وقت الجلسة<input type="time" required value={form.time} onChange={change('time')} /></label>
      <div className="form-hint"><CalendarDays size={15} />سيُضاف الموعد إلى أجندة المحكمة ومسار القضية.</div>
      <div className="modal-actions"><button type="button" className="button-plain" onClick={onClose}>إلغاء</button><button type="submit" className="button-primary"><CalendarDays size={16} />حفظ الموعد</button></div>
    </form>
  </Modal>
}

function Modal({ title, subtitle, onClose, children }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="modal-window" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-heading"><div><h2 id="modal-title">{title}</h2><p>{subtitle}</p></div><button type="button" className="icon-button" onClick={onClose} aria-label="إغلاق"><X size={18} /></button></div>{children}</section></div>
}

function AccessNotice() {
  return <section className="panel access-panel"><div className="access-mark"><ShieldCheck size={25} /></div><div><h2>هذه المساحة متاحة لأمين السر</h2><p>يمكنك الاطلاع على القضايا والتقارير، بينما تظل إعدادات الحقول والواجهات والاستعلامات مخصصة لإدارة النظام.</p></div></section>
}

function FirstAdminSetup({ onCreate, localMode }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const normalizedUsername = username.trim()
    if (!normalizedUsername) {
      setError('أدخل اسم المستخدم للمدير.')
      return
    }
    if (password.length < 4) {
      setError('يجب أن تتكون كلمة المرور من 4 أحرف على الأقل.')
      return
    }
    if (password !== confirmation) {
      setError('كلمتا المرور غير متطابقتين.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      await onCreate(normalizedUsername, password)
    } catch (setupError) {
      setError(setupError.message || 'تعذر إنشاء حساب المدير.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-screen" dir="rtl">
      <section className="login-identity">
        <div className="login-brand"><span className="login-brand-mark"><Gavel size={23} /></span><span><strong>نظام القضايا</strong><small>إعداد المحكمة</small></span></div>
        <div className="login-identity-copy">
          <div className="login-court-tag"><i /> الجمهورية اليمنية <span>·</span> السلطة القضائية</div>
          <h1>تهيئة<br /><em>النظام لأول مرة</em></h1>
          <p>{localMode ? 'أنشئ حساب المدير المحلي لإدارة بيانات هذا الجهاز.' : 'أنشئ حساب المدير الأساسي على الخادم لإدارة المستخدمين والبيانات.'}</p>
        </div>
        <div className="login-identity-footer"><span>الإعداد الأولي</span><span>نسخة النظام ١.٠</span></div>
      </section>

      <section className="login-form-area">
        <form className="login-form" onSubmit={submit}>
          <div className="login-form-heading"><span className="login-form-kicker">تفعيل النظام</span><h2>إنشاء حساب المدير</h2><p>{localMode ? 'يُحفظ هذا الحساب على الجهاز الحالي فقط.' : 'تظهر هذه النافذة مرة واحدة فقط عند تشغيل النظام لأول مرة.'}</p></div>
          <div className="login-role-note"><ShieldCheck size={16} /><span>سيكون لهذا الحساب صلاحية إدارة النظام كاملة.</span></div>
          <label className="login-input-label" htmlFor="admin-username">اسم المستخدم</label>
          <div className="login-input-wrap"><UserRound size={17} /><input id="admin-username" autoComplete="username" autoCapitalize="none" value={username} onChange={(event) => { setUsername(event.target.value); setError('') }} placeholder="مثال: court.admin" required /></div>
          <label className="login-input-label" htmlFor="admin-password">كلمة المرور</label>
          <div className="login-input-wrap"><KeyRound size={17} /><input id="admin-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={(event) => { setPassword(event.target.value); setError('') }} placeholder="4 أحرف على الأقل" required /><button type="button" className="password-toggle" aria-label={showPassword ? 'إخفاء كلمات المرور' : 'إظهار كلمات المرور'} onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'إخفاء' : 'إظهار'}</button></div>
          <label className="login-input-label" htmlFor="admin-password-confirm">تأكيد كلمة المرور</label>
          <div className="login-input-wrap"><KeyRound size={17} /><input id="admin-password-confirm" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={confirmation} onChange={(event) => { setConfirmation(event.target.value); setError('') }} placeholder="أعد إدخال كلمة المرور" required /></div>
          {error && <p className="login-error" role="alert">{error}</p>}
          <button type="submit" className="login-submit" disabled={submitting}><span>{submitting ? 'جارٍ إنشاء الحساب...' : 'إنشاء المدير والدخول'}</span>{submitting ? <RefreshCw size={17} /> : <ShieldCheck size={17} />}</button>
        </form>
      </section>
    </main>
  )
}

function LoginScreen({ onLogin, authError, hasLegacyData, onExportLegacy, localMode }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (!username.trim() || !password.trim()) {
      setError('أدخل اسم المستخدم وكلمة المرور للمتابعة.')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      await onLogin(username.trim(), password)
    } catch (loginError) {
      setError(loginError.message || 'تعذر تسجيل الدخول.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-screen" dir="rtl">
      <section className="login-identity">
        <div className="login-brand"><span className="login-brand-mark"><Gavel size={23} /></span><span><strong>نظام القضايا</strong><small>إدارة أعمال المحاكم</small></span></div>
        <div className="login-identity-copy">
          <div className="login-court-tag"><i /> الجمهورية اليمنية <span>·</span> السلطة القضائية</div>
          <h1>مساحة عمل<br /><em>المحكمة</em></h1>
          <p>متابعة منظمة للقضايا والجلسات في محكمتك.</p>
          <div className="login-court-stamp"><Scale size={18} /><span><small>المحكمة النشطة</small><strong>محكمة غرب الأمانة · صنعاء</strong></span></div>
        </div>
        <div className="login-identity-footer"><span>بوابة إدارة القضايا</span><span>نسخة تجريبية ١.٠</span></div>
      </section>

      <section className="login-form-area">
        <div className="login-mobile-brand"><span className="login-brand-mark"><Gavel size={20} /></span><strong>نظام القضايا</strong></div>
        <form className="login-form" onSubmit={submit}>
          <div className="login-form-heading"><span className="login-form-kicker">أهلاً بعودتك</span><h2>تسجيل الدخول</h2><p>أدخل بيانات حساب المحكمة للمتابعة.</p></div>
          <div className="login-role-note"><ShieldCheck size={16} /><span>{localMode ? 'تُتحقق بيانات الدخول محلياً على هذا الجهاز.' : 'تُحدد صلاحياتك من حساب المحكمة بعد التحقق من الخادم.'}</span></div>
          <label className="login-input-label" htmlFor="login-username">اسم المستخدم</label>
          <div className="login-input-wrap"><UserRound size={17} /><input id="login-username" autoComplete="username" autoCapitalize="none" value={username} onChange={(event) => { setUsername(event.target.value); setError('') }} placeholder="أدخل اسم المستخدم" required /></div>
          <label className="login-input-label" htmlFor="login-password">كلمة المرور</label>
          <div className="login-input-wrap"><KeyRound size={17} /><input id="login-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(event) => { setPassword(event.target.value); setError('') }} placeholder="أدخل كلمة المرور" required /><button type="button" className="password-toggle" aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'إخفاء' : 'إظهار'}</button></div>
          {(error || authError) && <p className="login-error" role="alert">{error || authError}</p>}
          <button type="submit" className="login-submit" disabled={submitting}><span>{submitting ? 'جارٍ التحقق...' : 'الدخول إلى النظام'}</span>{submitting ? <RefreshCw size={17} /> : <LogIn size={17} />}</button>
          <div className="login-demo-note">{localMode ? <HardDrive size={15} /> : <ShieldCheck size={15} />}<span>{localMode ? 'تظل القضايا والجلسات في قاعدة الجهاز ولا تحتاج إلى اتصال بالإنترنت.' : 'يتم التحقق من بياناتك وصلاحيتك لدى خادم المحكمة.'}</span></div>
          {hasLegacyData && <div className="legacy-export-control"><span>توجد بيانات قديمة محفوظة على هذا الجهاز.</span><button type="button" className="button-secondary" onClick={onExportLegacy}><ArrowDownToLine size={14} />تنزيل نسخة قبل الربط</button></div>}
        </form>
        <div className="login-form-footer">مساحة عمل المحكمة <span>·</span> نظام إدارة القضايا والجلسات</div>
      </section>
    </main>
  )
}

function Scale({ size = 20, strokeWidth = 2 }) {
  return <Gavel size={size} strokeWidth={strokeWidth} />
}

export default App
