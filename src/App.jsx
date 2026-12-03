import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Check, Gavel, Plus, RefreshCw } from 'lucide-react'
import {
  configureServerEndpoint,
  createFirstAdmin,
  deleteCaseRecord,
  getBootstrapStatus,
  getServerEndpoint,
  getWorkspace,
  isLocalMode,
  login as apiLogin,
  logout as apiLogout,
  restoreSession,
  saveWorkspace,
  getChatUsers,
  getChatMessages,
  uploadChatAttachment,
  sendChatMessage,
  getSyncedNotifications,
  markSyncedNotificationRead,
  markAllSyncedNotificationsRead,
} from './api.js'
import { flushLocalDatabase, getLocalValue, removeLocalValue, setLocalValue } from './localDatabase.js'
import {
  INITIAL_CASE_TYPES,
  INITIAL_COURTS,
  INITIAL_DEPARTMENTS,
  INITIAL_FIELDS,
  INITIAL_REPORT_OPTIONS,
  INITIAL_SAVED_QUERIES,
  INITIAL_VIEWS,
  INITIAL_WORKFLOW_STAGES,
  PAGE_TITLES,
  addCustomFieldToState,
  applyCaseSaveToWorkspace,
  buildCasesCsv,
  deleteCaseFromWorkspace,
  filterAndSortCases,
  normalizeWorkspaceState,
  removeCustomFieldFromState,
  renameCustomFieldInState,
  scopeByCourt,
} from './utils/caseLogic.js'
import {
  DEFAULT_NOTIFICATION_PREFS,
  buildCourtAlerts,
  diffNewAlertTriggers,
  formatSystemNotificationPayload,
  normalizeNotificationPrefs,
  pruneDeletedCaseAlertIds,
  mergeSyncedAndCourtAlerts,
} from './utils/notifications.js'
import { countUnreadChatNotifications } from './utils/chatLogic.js'
import { useRealtimeSync } from './hooks/useRealtimeSync.js'
import {
  dispatchPhoneNotification,
  getPhoneNotificationStatus,
  refreshOrOpenNotificationSettings,
  registerNotificationServiceWorker,
  requestPhoneNotificationAccess,
  subscribePhoneNotificationClicks,
  syncScheduledPhoneReminders,
} from './utils/phoneNotifications.js'
import { usePWAInstall } from './hooks/usePWAInstall.js'
import { formatDate, formatDateTime, formatLongArabicDate, formatNumber } from './utils/dateUtils.js'
import { ROLE_LABELS, canAccessControlPanel, getAvailableControlPanelTabs, normalizePermissions } from './utils/permissions.js'
import { FirstAdminSetup, LoginScreen } from './components/AuthScreens.jsx'
import { Sidebar } from './components/Sidebar.jsx'
import { Topbar } from './components/Topbar.jsx'
import { Dashboard } from './components/Dashboard.jsx'
import { CasesPage } from './components/CasesPage.jsx'
import { SessionsPage } from './components/SessionsPage.jsx'
import { LocationsPage } from './components/LocationsPage.jsx'
import { ReportsPage } from './components/ReportsPage.jsx'
import { ChatPage } from './components/ChatPage.jsx'
import { AccessNotice, SettingsPage } from './components/SettingsPage.jsx'
import { CaseDrawer } from './components/CaseDrawer.jsx'
import { CaseModal, SessionModal } from './components/Modals.jsx'
import './App.css'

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

function readLocalWorkspaceBackup() {
  const read = (key, fallback) => {
    try {
      const value = getLocalValue(key)
      return value ? JSON.parse(value) : fallback
    } catch {
      return fallback
    }
  }
  const fields = read('qadaa-fields', INITIAL_FIELDS)
  return normalizeWorkspaceState({
    cases: read('qadaa-cases', []),
    sessions: read('qadaa-sessions', []),
    customFields: fields.filter((field) => !INITIAL_FIELDS.includes(field)),
    visibleColumns: read('qadaa-columns', INITIAL_VIEWS),
    savedQueries: read('qadaa-query-definitions', read('qadaa-queries', INITIAL_SAVED_QUERIES)),
    caseTypes: read('qadaa-case-types', INITIAL_CASE_TYPES),
    courts: read('qadaa-courts', INITIAL_COURTS),
    departments: read('qadaa-sections', INITIAL_DEPARTMENTS),
    workflowStages: read('qadaa-workflow-stages', INITIAL_WORKFLOW_STAGES),
    reportOptions: read('qadaa-reports', INITIAL_REPORT_OPTIONS),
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
  setters.setCustomFields([...INITIAL_FIELDS, ...state.customFields])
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
  const [serverEndpoint, setServerEndpoint] = useState(getServerEndpoint)
  const [cases, setCases] = useStoredState('qadaa-cases', [])
  const [sessions, setSessions] = useStoredState('qadaa-sessions', [])
  const [role, setRole] = useStoredState('qadaa-role', 'clerk')
  const [currentUser, setCurrentUser] = useState(null)
  const [authenticated, setAuthenticated] = useState(false)
  const [authReady, setAuthReady] = useState(false)
  const [setupRequired, setSetupRequired] = useState(false)
  const [authError, setAuthError] = useState('')
  const [syncStatus, setSyncStatus] = useState('checking')
  const [hasLegacyData, setHasLegacyData] = useState(hasLocalWorkspaceData)

  const [customFields, setCustomFields] = useStoredState('qadaa-fields', INITIAL_FIELDS)
  const [savedQueries, setSavedQueries] = useStoredState('qadaa-query-definitions', INITIAL_SAVED_QUERIES)
  const [caseTypes, setCaseTypes] = useStoredState('qadaa-case-types', INITIAL_CASE_TYPES)
  const [courts, setCourts] = useStoredState('qadaa-courts', INITIAL_COURTS)
  const [departments, setDepartments] = useStoredState('qadaa-sections', INITIAL_DEPARTMENTS)
  const [workflowStages, setWorkflowStages] = useStoredState('qadaa-workflow-stages', INITIAL_WORKFLOW_STAGES)
  const [reportOptions, setReportOptions] = useStoredState('qadaa-reports', INITIAL_REPORT_OPTIONS)
  const [visibleColumns, setVisibleColumns] = useStoredState('qadaa-columns', INITIAL_VIEWS)
  const [defaultPage, setDefaultPage] = useStoredState('qadaa-default-page', 'dashboard')
  const [activeCourt, setActiveCourt] = useStoredState('qadaa-active-court', 'جميع المحاكم')

  const [activePage, setActivePage] = useState(() => (Object.hasOwn(PAGE_TITLES, defaultPage) ? defaultPage : 'dashboard'))
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('الكل')
  const [caseSort, setCaseSort] = useState('session')
  const [activeQueryId, setActiveQueryId] = useState('')
  const [holderFilter, setHolderFilter] = useState('الكل')
  const [locationSort, setLocationSort] = useState('latest')
  const [selectedId, setSelectedId] = useState(null)
  const [modal, setModal] = useState(null)
  const [settingsTab, setSettingsTab] = useState('المستخدمون والصلاحيات')
  const [toast, setToast] = useState('')
  const [reportFilter, setReportFilter] = useState('كل المحاكم')
  const [notificationPrefs, setNotificationPrefs] = useStoredState('qadaa-notif-prefs', DEFAULT_NOTIFICATION_PREFS)
  const [dismissedAlertIds, setDismissedAlertIds] = useStoredState('qadaa-dismissed-alerts', [])
  const [phoneNotificationStatus, setPhoneNotificationStatus] = useState({
    supported: false,
    mode: 'web',
    permission: 'default',
    isIOS: false,
    isStandalone: false,
    needsHomeScreenForIOS: false,
  })

  const [chatUsers, setChatUsers] = useState([])
  const [chatRoomType, setChatRoomType] = useState('public')
  const [chatSelectedPeerId, setChatSelectedPeerId] = useState(null)
  const [chatMessages, setChatMessages] = useState([])
  const [loadingChatMessages, setLoadingChatMessages] = useState(false)
  const [syncedNotifications, setSyncedNotifications] = useState([])

  const loadChatUsers = async () => {
    if (!authenticated) return
    try {
      const users = await getChatUsers()
      if (Array.isArray(users)) setChatUsers(users)
    } catch {}
  }

  const loadChatMessages = async (roomType, peerId) => {
    if (!authenticated) return
    setLoadingChatMessages(true)
    try {
      const msgs = await getChatMessages({ roomType, peerId })
      if (Array.isArray(msgs)) setChatMessages(msgs)
    } catch {
      setChatMessages([])
    } finally {
      setLoadingChatMessages(false)
    }
  }

  useEffect(() => {
    if (authenticated) {
      loadChatUsers()
      getSyncedNotifications().then((list) => {
        if (Array.isArray(list)) setSyncedNotifications(list)
      }).catch(() => {})
    }
  }, [authenticated])

  useEffect(() => {
    if (authenticated && activePage === 'chat') {
      loadChatMessages(chatRoomType, chatSelectedPeerId)
      loadChatUsers()
    }
  }, [authenticated, activePage, chatRoomType, chatSelectedPeerId])

  const { connected: realtimeConnected, onlineUserIds } = useRealtimeSync({
    authenticated,
    onPresence: () => {
      loadChatUsers()
    },
    onChatMessage: (message) => {
      setChatMessages((prev) => {
        if (prev.some((m) => m.id === message.id)) return prev
        const isPublicMsg = message.roomType === 'public' && chatRoomType === 'public'
        const isPrivateMsg = message.roomType === 'private' && chatRoomType === 'private' && (message.senderId === chatSelectedPeerId || message.recipientId === chatSelectedPeerId)
        if (isPublicMsg || isPrivateMsg) {
          return [...prev, message]
        }
        return prev
      })
    },
    onNotificationCreated: (notification) => {
      setSyncedNotifications((prev) => [notification, ...prev.filter((n) => n.id !== notification.id)])
    },
    onNotificationRead: (id) => {
      setSyncedNotifications((prev) => prev.map((n) => n.id === id ? { ...n, read: true } : n))
    },
    onNotificationReadAll: (readIds) => {
      const readSet = new Set(readIds)
      setSyncedNotifications((prev) => prev.map((n) => readSet.has(n.id) ? { ...n, read: true } : n))
    },
    onWorkspaceUpdated: (payload) => {
      if (payload?.workspace) {
        hydrateWorkspaceState(payload.workspace, workspaceSettersRef.current)
        notify('تم تحديث مساحة العمل تلقائياً من جهاز آخر')
      }
    },
  })

  async function handleSendChatMessage({ roomType, recipientId, body, attachments }) {
    try {
      const attachmentIds = []
      for (const file of attachments) {
        const uploaded = await uploadChatAttachment({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          dataBase64: file.dataBase64,
        })
        if (uploaded?.id) attachmentIds.push(uploaded.id)
      }
      const sent = await sendChatMessage({ roomType, recipientId, body, attachmentIds })
      if (sent) {
        setChatMessages((prev) => {
          if (prev.some((m) => m.id === sent.id)) return prev
          return [...prev, sent]
        })
      }
    } catch (err) {
      notify(err.message || 'تعذر إرسال الرسالة')
    }
  }

  const handleSelectChatNotification = ({ roomType, peerId }) => {
    setActivePage('chat')
    if (roomType === 'private' && peerId) {
      setChatRoomType('private')
      setChatSelectedPeerId(peerId)
    } else {
      setChatRoomType('public')
      setChatSelectedPeerId(null)
    }
  }

  const pwaInstall = usePWAInstall()
  const pushedAlertIdsRef = useRef([])
  const initialAlertSyncDoneRef = useRef(false)
  const printTimestampRef = useRef(null)
  const toastTimerRef = useRef(null)
  const workspaceSettersRef = useRef({
    setCases,
    setSessions,
    setCustomFields,
    setVisibleColumns,
    setSavedQueries,
    setCaseTypes,
    setCourts,
    setDepartments,
    setWorkflowStages,
    setReportOptions,
    setDefaultPage,
    setActivePage,
  })
  const remoteVersionRef = useRef(null)
  const lastSavedSignatureRef = useRef('')
  const syncQueueRef = useRef(Promise.resolve())
  const syncTimerRef = useRef(null)
  const syncPausedRef = useRef(false)
  const syncInFlightRef = useRef(false)

  const managedCustomFields = customFields.filter((field) => !INITIAL_FIELDS.includes(field))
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

  useEffect(() => {
    registerNotificationServiceWorker()
    getPhoneNotificationStatus().then(setPhoneNotificationStatus).catch(() => {})

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      const linkedCaseId = url.searchParams.get('caseId')
      if (linkedCaseId) {
        setSelectedId(linkedCaseId)
        url.searchParams.delete('caseId')
        window.history.replaceState({}, '', url.toString())
      }
    }

    const syncPermissionState = () => {
      getPhoneNotificationStatus().then(setPhoneNotificationStatus).catch(() => {})
    }

    window.addEventListener('focus', syncPermissionState)
    document.addEventListener('visibilitychange', syncPermissionState)

    let permStatusObj = null
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions.query({ name: 'notifications' }).then((status) => {
        permStatusObj = status
        status.addEventListener('change', syncPermissionState)
      }).catch(() => {})
    }

    const unsubscribeClicks = subscribePhoneNotificationClicks((caseId) => {
      if (caseId) setSelectedId(caseId)
    })

    return () => {
      window.removeEventListener('focus', syncPermissionState)
      document.removeEventListener('visibilitychange', syncPermissionState)
      if (permStatusObj) {
        permStatusObj.removeEventListener('change', syncPermissionState)
      }
      unsubscribeClicks()
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  function notify(message) {
    setToast(message)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(''), 3000)
  }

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
      setActivePage(Object.hasOwn(PAGE_TITLES, defaultPage) ? defaultPage : 'dashboard')
    }
    setCurrentUser(result.user)
    setRole(result.user.role)
    if (!localMode) setHasLegacyData(false)
    syncPausedRef.current = false
    setSyncStatus(localMode ? 'local' : 'synced')
    setAuthenticated(true)
  }

  async function handleCreateFirstAdmin(username, password) {
    setAuthError('')
    const result = await createFirstAdmin(username, password)
    setCurrentUser(result.user)
    setRole(result.user.role)
    setSetupRequired(false)
    if (localMode) {
      remoteVersionRef.current = null
      lastSavedSignatureRef.current = workspaceSignature
    } else if (cases.length || sessions.length) {
      try {
        const localState = readLocalWorkspaceBackup()
        const saved = await saveWorkspace(localState, result.version)
        remoteVersionRef.current = saved.version
        lastSavedSignatureRef.current = JSON.stringify(normalizeWorkspaceState(localState))
      } catch {
        const state = normalizeWorkspaceState(result.state)
        hydrateWorkspaceState(result.state, workspaceSettersRef.current)
        remoteVersionRef.current = result.version
        lastSavedSignatureRef.current = JSON.stringify(state)
      }
    } else {
      const state = normalizeWorkspaceState(result.state)
      hydrateWorkspaceState(result.state, workspaceSettersRef.current)
      remoteVersionRef.current = result.version
      lastSavedSignatureRef.current = JSON.stringify(state)
    }
    syncPausedRef.current = false
    if (!localMode) setHasLegacyData(false)
    setSyncStatus(localMode ? 'local' : 'synced')
    setAuthenticated(true)
  }

  async function saveEndpoint(value) {
    const updated = configureServerEndpoint(value)
    setServerEndpoint(updated)
    await flushLocalDatabase()
    window.location.reload()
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
    link.download = 'نسخة-البيانات-المحلية.json'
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
      pushedAlertIdsRef.current = []
      initialAlertSyncDoneRef.current = false
      setSelectedId(null)
      setModal(null)
      setCurrentUser(null)
      setAuthenticated(false)
      setSyncStatus('checking')
      if (!localMode) {
        setCases([])
        setSessions([])
        setHasLegacyData(false)
      }
      removeLocalValue('qadaa-authenticated')
    }
  }

  useEffect(() => {
    const needsMigration = cases.some(
      (item) => !item.fileHolder || !Array.isArray(item.fileMovements) || Object.hasOwn(item, 'location'),
    )
    if (!needsMigration) return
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
  }, [cases, setCases])

  useEffect(() => {
    let active = true
    if (localMode) {
      setSyncStatus('local')
      Promise.all([getBootstrapStatus(), restoreSession()])
        .then(([bootstrap, sessionResult]) => {
          if (!active) return
          setSetupRequired(bootstrap.setupRequired)
          if (sessionResult?.user) {
            setCurrentUser(sessionResult.user)
            setRole(sessionResult.user.role)
            setAuthenticated(true)
          }
        })
        .catch((error) => {
          if (active) setAuthError(error.message)
        })
        .finally(() => {
          if (active) setAuthReady(true)
        })
      return () => { active = false }
    }

    Promise.all([
      getBootstrapStatus()
        .then((result) => {
          if (active) setSetupRequired(result.setupRequired)
        })
        .catch(() => {}),
      restoreSession()
        .then((result) => {
          if (!active || !result) return
          const state = normalizeWorkspaceState(result.state)
          hydrateWorkspaceState(result.state, workspaceSettersRef.current)
          setCurrentUser(result.user)
          setRole(result.user.role)
          remoteVersionRef.current = result.version
          lastSavedSignatureRef.current = JSON.stringify(state)
          setHasLegacyData(false)
          syncPausedRef.current = false
          setSyncStatus('synced')
          setAuthenticated(true)
        })
        .catch((error) => {
          if (!active) return
          setSyncStatus('offline')
          if (error.status !== 401) setAuthError(error.message)
        }),
    ]).finally(() => {
      if (active) setAuthReady(true)
    })

    return () => { active = false }
  }, [localMode, setRole])

  const effectiveRole = currentUser?.role || role
  const permissions = normalizePermissions(currentUser?.permissions, effectiveRole)
  const isClerk = effectiveRole === 'clerk'
  const isAdmin = effectiveRole === 'admin'
  const canCreateCase = permissions.createCase
  const canEditCase = permissions.editCase
  const canDeleteCase = permissions.deleteCase
  const canManageSessions = permissions.manageSessions
  const canMoveFiles = permissions.moveFiles
  const canChangeWorkflow = permissions.changeWorkflow
  const canViewReports = permissions.viewReports
  const canManageFields = permissions.manageFields
  const canManageSettings = permissions.manageSettings
  const canOpenControlPanel = canAccessControlPanel(permissions)
  const availableControlPanelTabs = getAvailableControlPanelTabs(permissions)
  const roleLabel = ROLE_LABELS[effectiveRole] || 'أمين السر'
  const actorLabel = roleLabel

  const selectedCase = cases.find((item) => item.id === selectedId)
  const activeQuery = savedQueries.find((query) => query.id === activeQueryId)
  const effectiveSearch = activeQuery ? activeQuery.term : search
  const effectiveStatus = activeQuery ? activeQuery.status : statusFilter
  const effectiveSort = activeQuery ? activeQuery.sort : caseSort

  const filteredCases = filterAndSortCases(cases, {
    search: effectiveSearch,
    statusFilter: effectiveStatus,
    caseSort: effectiveSort,
    activeCourt,
  })

  const normalizedNotificationPrefs = normalizeNotificationPrefs(notificationPrefs)
  const courtAlerts = buildCourtAlerts(cases, sessions, activeCourt, normalizedNotificationPrefs, dismissedAlertIds)
  const alerts = mergeSyncedAndCourtAlerts(courtAlerts, syncedNotifications, normalizedNotificationPrefs)
  const unreadAlertsCount = alerts.filter((alert) => !alert.read).length
  const unreadChatCount = countUnreadChatNotifications(syncedNotifications)

  function markAlertRead(alertId) {
    if (!alertId) return
    setDismissedAlertIds((prev) => {
      const list = Array.isArray(prev) ? prev : []
      if (list.includes(alertId)) return list
      return [...list.slice(-199), alertId]
    })
  }

  function markAllAlertsRead() {
    const ids = alerts.map((alert) => alert.id)
    if (ids.length === 0) return
    setDismissedAlertIds((prev) => {
      const merged = new Set([...(Array.isArray(prev) ? prev : []), ...ids])
      return Array.from(merged).slice(-200)
    })
    notify('تم تحديد جميع التنبيهات كمقروءة')
  }

  function sendLivePhoneNotification({ title, body, tag, caseId = '' }) {
    if (
      !authenticated ||
      !normalizedNotificationPrefs.phoneEnabled ||
      !normalizedNotificationPrefs.notifyUpdates ||
      phoneNotificationStatus.permission !== 'granted'
    ) {
      return
    }
    dispatchPhoneNotification({
      title,
      body,
      tag,
      caseId,
      vibrate: normalizedNotificationPrefs.vibrate,
      onOpenCase: (id) => setSelectedId(id),
    })
  }

  async function refreshPhoneNotificationStatus() {
    const freshStatus = await getPhoneNotificationStatus()
    setPhoneNotificationStatus(freshStatus)
    return freshStatus
  }

  async function handleEnablePhoneNotifications() {
    const result = await requestPhoneNotificationAccess()
    const freshStatus = await getPhoneNotificationStatus()
    setPhoneNotificationStatus(freshStatus)
    if (result.granted) {
      const updatedPrefs = { ...normalizedNotificationPrefs, phoneEnabled: true }
      setNotificationPrefs(updatedPrefs)
      await dispatchPhoneNotification({
        title: 'تم تفعيل إشعارات الهاتف · نظام القضايا',
        body: 'ستصلك تنبيهات الجلسات اليومية والقضايا العاجلة على هذا الجهاز.',
        tag: 'phone-enabled-welcome',
        vibrate: updatedPrefs.vibrate,
      })
      syncScheduledPhoneReminders(sessions, updatedPrefs)
      notify('تم تفعيل إشعارات الهاتف بنجاح')
    } else if (result.permission === 'denied') {
      notify('تم حظر الإشعارات؛ اسمح بها من إعدادات المتصفح أو الهاتف')
    } else if (freshStatus.needsHomeScreenForIOS) {
      notify('أضف التطبيق إلى الشاشة الرئيسية في iPhone لتفعيل الإشعارات')
    } else {
      notify('لم يتم منح إذن الإشعارات بعد')
    }
  }

  async function handleOpenNotificationSettings() {
    const result = await refreshOrOpenNotificationSettings()
    setPhoneNotificationStatus(result.status)
    if (result.granted) {
      const updatedPrefs = { ...normalizedNotificationPrefs, phoneEnabled: true }
      setNotificationPrefs(updatedPrefs)
      await dispatchPhoneNotification({
        title: 'تم تفعيل إشعارات الهاتف · نظام القضايا',
        body: 'ستصلك تنبيهات الجلسات اليومية والقضايا العاجلة على هذا الجهاز.',
        tag: 'phone-enabled-welcome',
        vibrate: updatedPrefs.vibrate,
      })
      syncScheduledPhoneReminders(sessions, updatedPrefs)
      notify('تم تفعيل إشعارات الهاتف بنجاح')
      return { status: 'granted', guidance: null }
    }
    if (result.openedNative) {
      notify('تم فتح إعدادات الإشعارات في الهاتف؛ فعّل الإشعارات ثم عد للتطبيق')
      return { status: 'opened-native', guidance: result.guidance }
    }
    notify('اتبع خطوات التفعيل الظاهرة لفتح إعدادات الإشعارات في جهازك')
    return { status: 'show-guide', guidance: result.guidance }
  }

  async function handleSendTestNotification() {
    const sent = await dispatchPhoneNotification({
      title: 'إشعار تجريبي · نظام القضايا',
      body: unreadAlertsCount > 0
        ? `لديك ${unreadAlertsCount} تنبيهات نشطة في سجل المحكمة.`
        : 'نظام التنبيهات وإشعارات الهاتف يعمل بنجاح.',
      tag: 'court-test-notification',
      caseId: alerts[0]?.caseId || '',
      vibrate: normalizedNotificationPrefs.vibrate,
      onOpenCase: (id) => setSelectedId(id),
    })
    notify(sent ? 'تم إرسال إشعار تجريبي إلى جهازك' : 'تأكد من السماح بالإشعارات في إعدادات المتصفح')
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
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null
      syncWorkspace(latestWorkspaceRef.current)
    }, 450)
    return () => {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current)
        syncTimerRef.current = null
      }
    }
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

  useEffect(() => {
    if (!authenticated) return
    syncScheduledPhoneReminders(sessions, normalizedNotificationPrefs)
  }, [
    authenticated,
    sessions,
    normalizedNotificationPrefs.phoneEnabled,
    normalizedNotificationPrefs.notifySessions,
    normalizedNotificationPrefs.remindDaysBefore,
    phoneNotificationStatus.permission,
  ])

  useEffect(() => {
    if (!authenticated) return
    if (!normalizedNotificationPrefs.phoneEnabled || phoneNotificationStatus.permission !== 'granted') return

    const pending = diffNewAlertTriggers(pushedAlertIdsRef.current, alerts)
    if (pending.length === 0) {
      initialAlertSyncDoneRef.current = true
      return
    }

    pushedAlertIdsRef.current = [...pushedAlertIdsRef.current, ...pending.map((item) => item.id)].slice(-200)

    if (!initialAlertSyncDoneRef.current) {
      initialAlertSyncDoneRef.current = true
      if (pending.length > 2) {
        dispatchPhoneNotification({
          title: `تنبيهات المحكمة (${pending.length})`,
          body: `${pending[0].title} — ${pending[0].detail}`,
          tag: 'court-summary-alerts',
          caseId: pending[0].caseId || '',
          vibrate: normalizedNotificationPrefs.vibrate,
          onOpenCase: (id) => setSelectedId(id),
        })
        return
      }
    }

    pending.slice(0, 2).forEach((alert) => {
      const payload = formatSystemNotificationPayload(alert)
      dispatchPhoneNotification({
        title: payload.title,
        body: payload.body,
        tag: payload.tag,
        caseId: payload.caseId,
        vibrate: normalizedNotificationPrefs.vibrate,
        onOpenCase: (id) => setSelectedId(id),
      })
    })
  }, [
    authenticated,
    alerts,
    normalizedNotificationPrefs.phoneEnabled,
    normalizedNotificationPrefs.vibrate,
    phoneNotificationStatus.permission,
  ])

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

  function resetCaseFilters() {
    setSearch('')
    setStatusFilter('الكل')
    setCaseSort('session')
    setActiveQueryId('')
  }

  function updateCase(caseId, updates, eventLabel) {
    const recordedAt = new Date().toISOString()
    setCases((items) => items.map((item) => (
      item.id === caseId
        ? {
            ...item,
            ...updates,
            history: eventLabel
              ? [{ date: formatDateTime(recordedAt), recordedAt, label: eventLabel, by: actorLabel }, ...(item.history ?? [])]
              : (item.history ?? []),
          }
        : item
    )))
  }

  function recordWorkflowStage(caseId, nextStage) {
    if (!canChangeWorkflow) {
      notify('لا يملك حسابك صلاحية تغيير مسار القضية')
      return
    }
    if (!workflowStages.includes(nextStage)) return
    const item = cases.find((entry) => entry.id === caseId)
    if (!item || item.status === nextStage) return
    updateCase(caseId, { status: nextStage }, `تغيير مسار القضية إلى ${nextStage}`)
    sendLivePhoneNotification({
      title: 'تحديث مسار قضية',
      body: `القضية ${item.id} (${item.subject}) ← ${nextStage}`,
      tag: `workflow-${item.id}`,
      caseId: item.id,
    })
    notify(`تم تحديث المسار إلى ${nextStage}`)
  }

  function moveFile(caseId, nextHolder) {
    if (!canMoveFiles) {
      notify('لا يملك حسابك صلاحية نقل حيازة الملفات')
      return
    }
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
      by: actorLabel,
    }
    updateCase(caseId, {
      fileHolder: nextHolder,
      fileMovements: [movement, ...(selected.fileMovements ?? [])],
    }, `نقل الملف من ${currentHolder} إلى ${nextHolder}`)
    sendLivePhoneNotification({
      title: 'نقل حيازة ملف',
      body: `القضية ${selected.id} أصبحت لدى ${nextHolder}`,
      tag: `custody-${selected.id}`,
      caseId: selected.id,
    })
    notify(`تم تسجيل تسليم الملف إلى ${nextHolder}`)
  }

  function addCustomField(rawName) {
    if (!canManageFields) {
      notify('لا يملك حسابك صلاحية إضافة أو تعديل الحقول')
      return false
    }
    const result = addCustomFieldToState(managedCustomFields, visibleColumns, rawName)
    if (!result.ok) {
      notify(result.error)
      return false
    }
    setCustomFields([...INITIAL_FIELDS, ...result.customFields])
    setVisibleColumns(result.visibleColumns)
    notify(`تمت إضافة الحقل "${result.field}" وإظهاره في الجداول`)
    return true
  }

  function renameCustomField(oldName, rawNewName) {
    if (!canManageFields) {
      notify('لا يملك حسابك صلاحية تعديل الحقول')
      return false
    }
    const result = renameCustomFieldInState(
      { customFields: managedCustomFields, visibleColumns, cases },
      oldName,
      rawNewName,
    )
    if (!result.ok) {
      notify(result.error)
      return false
    }
    setCustomFields([...INITIAL_FIELDS, ...result.customFields])
    setVisibleColumns(result.visibleColumns)
    setCases(result.cases)
    notify(`تم تعديل اسم الحقل إلى "${String(rawNewName).trim()}"`)
    return true
  }

  function removeCustomField(targetName) {
    if (!canManageFields) {
      notify('لا يملك حسابك صلاحية حذف الحقول')
      return
    }
    const result = removeCustomFieldFromState(
      { customFields: managedCustomFields, visibleColumns, cases },
      targetName,
    )
    setCustomFields([...INITIAL_FIELDS, ...result.customFields])
    setVisibleColumns(result.visibleColumns)
    setCases(result.cases)
    notify(`تم حذف الحقل "${targetName}"`)
  }

  function saveCase(values, existingId) {
    if (existingId && !canEditCase) {
      const error = 'لا يملك حسابك صلاحية تعديل بيانات القضايا'
      notify(error)
      return { ok: false, error }
    }
    if (!existingId && !canCreateCase) {
      const error = 'لا يملك حسابك صلاحية قيد قضية جديدة'
      notify(error)
      return { ok: false, error }
    }
    const clerkDisplay = currentUser?.username ? `${roleLabel} (${currentUser.username})` : roleLabel
    const result = applyCaseSaveToWorkspace({
      cases,
      sessions,
      values,
      existingId,
      workflowStages,
      departments,
      actorLabel,
      clerkLabel: clerkDisplay,
    })
    if (!result.ok) {
      notify(result.error)
      return { ok: false, error: result.error }
    }
    setCases(result.cases)
    setSessions(result.sessions)
    if (existingId && selectedId === existingId) {
      setSelectedId(result.caseId)
    }
    setModal(null)
    sendLivePhoneNotification({
      title: existingId ? `تحديث بيانات قضية · ${result.caseId}` : `قيد قضية جديدة · ${result.caseId}`,
      body: values.subject,
      tag: `case-${result.caseId}`,
      caseId: result.caseId,
    })
    notify(existingId ? 'تم تحديث جميع بيانات القضية' : `تم قيد القضية ${result.caseId} بنجاح`)
    return { ok: true }
  }

  function deleteCase(caseId) {
    if (!canDeleteCase) {
      notify('لا يملك حسابك صلاحية حذف القضايا')
      return
    }
    const result = deleteCaseFromWorkspace({ cases, sessions, caseId })
    if (!result.ok) {
      notify(result.error)
      return
    }

    const hadUnsavedChanges = workspaceSignature !== lastSavedSignatureRef.current
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current)
      syncTimerRef.current = null
    }

    const nextSnapshot = {
      ...latestWorkspaceRef.current,
      cases: result.cases,
      sessions: result.sessions,
    }
    latestWorkspaceRef.current = nextSnapshot

    setCases(result.cases)
    setSessions(result.sessions)
    setDismissedAlertIds((prev) => pruneDeletedCaseAlertIds(prev, caseId, result.removedSessionIds))
    pushedAlertIdsRef.current = pruneDeletedCaseAlertIds(pushedAlertIdsRef.current, caseId, result.removedSessionIds)
    if (selectedId === caseId) setSelectedId(null)
    if (modal?.caseId === caseId || modal?.session?.caseId === caseId) setModal(null)

    if (!localMode && authenticated && !syncPausedRef.current && remoteVersionRef.current !== null) {
      syncQueueRef.current = syncQueueRef.current.then(async () => {
        syncInFlightRef.current = true
        setSyncStatus('syncing')
        try {
          if (!hadUnsavedChanges) {
            const response = await deleteCaseRecord(caseId)
            const normalized = normalizeWorkspaceState(response.state)
            remoteVersionRef.current = response.version
            lastSavedSignatureRef.current = JSON.stringify(normalized)
            setSyncStatus('synced')
          } else {
            const saved = await saveWorkspace(nextSnapshot, remoteVersionRef.current)
            remoteVersionRef.current = saved.version
            lastSavedSignatureRef.current = JSON.stringify(normalizeWorkspaceState(nextSnapshot))
            setSyncStatus('synced')
          }
        } catch (error) {
          if (error.status === 404) {
            try {
              const saved = await saveWorkspace(nextSnapshot, remoteVersionRef.current)
              remoteVersionRef.current = saved.version
              lastSavedSignatureRef.current = JSON.stringify(normalizeWorkspaceState(nextSnapshot))
              setSyncStatus('synced')
            } catch (fallbackError) {
              if (fallbackError.status === 409) {
                syncPausedRef.current = true
                keepConflictCopy(nextSnapshot)
                setSyncStatus('conflict')
              } else {
                setSyncStatus('offline')
              }
            }
          } else if (error.status === 409) {
            syncPausedRef.current = true
            keepConflictCopy(nextSnapshot)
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

    const removedSessionsCount = result.removedSessionIds.length
    notify(removedSessionsCount > 0
      ? `تم حذف القضية و${formatNumber(removedSessionsCount)} جلسات وجميع السجلات المرتبطة بها`
      : 'تم حذف القضية وجميع السجلات المرتبطة بها')
  }

  function saveSession(values, existingSessionId) {
    if (!canManageSessions) {
      notify('لا يملك حسابك صلاحية إدارة الجلسات')
      return
    }
    const selected = cases.find((item) => item.id === values.caseId)
    if (!selected) return

    if (existingSessionId) {
      setSessions((items) => items
        .map((item) => (item.id === existingSessionId ? { ...item, date: values.date, time: values.time } : item))
        .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)))
      updateCase(selected.id, { session: values.date }, `تعديل موعد الجلسة إلى ${formatDate(values.date)} الساعة ${values.time}`)
      setModal(null)
      sendLivePhoneNotification({
        title: 'تعديل موعد جلسة',
        body: `${selected.subject} · ${formatDate(values.date)} (${values.time})`,
        tag: `session-${selected.id}`,
        caseId: selected.id,
      })
      notify('تم تحديث موعد الجلسة')
      return
    }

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
    sendLivePhoneNotification({
      title: 'جدولة جلسة جديدة',
      body: `${selected.subject} · ${formatDate(values.date)} (${values.time})`,
      tag: `session-${selected.id}`,
      caseId: selected.id,
    })
    notify('تمت إضافة موعد الجلسة')
  }

  function updateSessionStatus(sessionId, status) {
    if (!canManageSessions) {
      notify('لا يملك حسابك صلاحية تحديث حالة الجلسة')
      return
    }
    setSessions((items) => items.map((item) => (item.id === sessionId ? { ...item, status } : item)))
    notify(`تم تحديث حالة الجلسة إلى ${status}`)
  }

  function deleteSession(sessionId) {
    if (!canManageSessions) {
      notify('لا يملك حسابك صلاحية حذف الجلسات')
      return
    }
    const target = sessions.find((s) => s.id === sessionId)
    const remaining = sessions.filter((s) => s.id !== sessionId)
    setSessions(remaining)
    if (target) {
      const nextForCase = remaining
        .filter((s) => s.caseId === target.caseId && s.status !== 'ملغاة')
        .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))[0]
      updateCase(target.caseId, { session: nextForCase?.date || '' }, 'حذف موعد جلسة من الأجندة')
    }
    notify('تم حذف الجلسة')
  }

  function exportReport() {
    if (!canViewReports) {
      notify('لا يملك حسابك صلاحية تصدير التقارير')
      return
    }
    const filtered = scopeByCourt(cases, reportFilter)
    const csv = buildCasesCsv(filtered)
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
      if (Array.isArray(data.customFields)) setCustomFields([...INITIAL_FIELDS, ...data.customFields.filter((field) => !INITIAL_FIELDS.includes(field))])
      if (Array.isArray(data.visibleColumns)) setVisibleColumns(data.visibleColumns)
      if (Array.isArray(data.savedQueries)) setSavedQueries(data.savedQueries)
      if (Array.isArray(data.caseTypes)) setCaseTypes(data.caseTypes)
      if (Array.isArray(data.courts)) setCourts(data.courts)
      if (Array.isArray(data.departments)) setDepartments(data.departments)
      if (Array.isArray(data.workflowStages)) setWorkflowStages(data.workflowStages)
      if (Array.isArray(data.reportOptions)) setReportOptions(data.reportOptions)
      if (Object.hasOwn(PAGE_TITLES, data.defaultPage)) setDefaultPage(data.defaultPage)
      notify('تمت استعادة البيانات والإعدادات')
    } catch {
      notify('تعذرت الاستعادة: ملف النسخة غير صالح')
    }
  }

  const todayDisplay = formatLongArabicDate(new Date())
  const printCriteria = activePage === 'cases'
    ? `${activeQuery ? `الاستعلام: ${activeQuery.name}` : `الحالة: ${statusFilter}`} · الترتيب: ${caseSort === 'session' ? 'موعد الجلسة' : caseSort === 'caseNumber' ? 'رقم القضية' : caseSort === 'newest' ? 'الأحدث قيداً' : 'الموضوع'}${search ? ` · البحث: ${search}` : ''}`
    : activePage === 'locations'
      ? `الحائز: ${holderFilter} · الترتيب: ${locationSort === 'latest' ? 'الأحدث نقلاً' : 'الأقدم نقلاً'}`
      : activePage === 'reports'
        ? `المحكمة: ${reportFilter}`
        : activePage === 'sessions'
          ? 'مرتبة حسب التاريخ والوقت'
          : `النطاق: ${activeCourt}`

  if (!authReady) {
    return (
      <main className="auth-loading" dir="rtl">
        <RefreshCw size={20} className="spin" />
        <span>جارٍ التحقق من جلسة الدخول...</span>
      </main>
    )
  }

  if (setupRequired) {
    return (
      <FirstAdminSetup
        onCreate={handleCreateFirstAdmin}
        localMode={localMode}
      />
    )
  }

  if (!authenticated) {
    return (
      <LoginScreen
        onLogin={handleLogin}
        authError={authError}
        hasLegacyData={hasLegacyData}
        onExportLegacy={exportLegacyData}
        localMode={localMode}
      />
    )
  }

  return (
    <div className={`app-shell ${selectedCase ? 'has-open-case' : ''}`} dir="rtl">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        cases={cases}
        sessions={sessions}
        courts={courts}
        activeCourt={activeCourt}
        onChangeCourt={(court) => {
          setActiveCourt(court)
          setReportFilter(court === 'جميع المحاكم' ? 'كل المحاكم' : court)
        }}
        canViewReports={canViewReports}
        canOpenControlPanel={canOpenControlPanel}
        unreadChatCount={unreadChatCount}
        roleLabel={roleLabel}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      <div className="workspace">
        <Topbar
          pageTitle={PAGE_TITLES[activePage]}
          activeCourt={activeCourt}
          search={search}
          onSearchChange={(value) => {
            setSearch(value)
            setActiveQueryId('')
          }}
          onSubmitSearch={() => {
            if (activePage !== 'cases') setActivePage('cases')
          }}
          syncStatus={syncStatus}
          onPrint={printCurrentPage}
          alerts={alerts}
          unreadCount={unreadAlertsCount}
          notificationPrefs={normalizedNotificationPrefs}
          onChangeNotificationPrefs={(nextPrefs) => setNotificationPrefs(normalizeNotificationPrefs(nextPrefs))}
          phoneNotificationStatus={phoneNotificationStatus}
          onEnablePhoneNotifications={handleEnablePhoneNotifications}
          onRefreshPhoneStatus={refreshPhoneNotificationStatus}
          onOpenNotificationSettings={handleOpenNotificationSettings}
          onSendTestNotification={handleSendTestNotification}
          onNotify={notify}
          onMarkAlertRead={async (id, source) => {
            if (source === 'synced') {
              try {
                await markSyncedNotificationRead(id)
                setSyncedNotifications((prev) => prev.map((n) => n.id === id ? { ...n, read: true } : n))
              } catch {}
            } else {
              markAlertRead(id)
            }
          }}
          onMarkAllAlertsRead={async () => {
            try {
              await markAllSyncedNotificationsRead()
              setSyncedNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
            } catch {}
            markAllAlertsRead()
          }}
          onSelectAlertCase={(caseId) => setSelectedId(caseId)}
          onSelectChatNotification={handleSelectChatNotification}
          pwaInstall={pwaInstall}
          roleLabel={roleLabel}
          onLogout={handleLogout}
        />

        {syncStatus === 'conflict' && (
          <div className="sync-conflict" role="alert">
            <span>يوجد تحديث أحدث على الخادم. احفظ نسخة تعديلات هذا الجهاز أو حمّل النسخة الأحدث.</span>
            <button type="button" className="button-secondary" onClick={downloadConflictCopy}>
              <ArrowDownToLine size={14} />حفظ تعديلات هذا الجهاز
            </button>
            <button type="button" className="button-primary" onClick={reloadLatestWorkspace}>
              <RefreshCw size={14} />تحميل آخر نسخة
            </button>
          </div>
        )}

        <main className="main-content">
          <div className="print-report-header">
            <div className="print-report-brand">
              <span className="brand-mark"><Gavel size={19} /></span>
              <span><strong>نظام إدارة القضايا</strong><small>الجمهورية اليمنية · {activeCourt}</small></span>
            </div>
            <div className="print-report-meta">
              <h2>{PAGE_TITLES[activePage]}</h2>
              <span ref={printTimestampRef}>تاريخ الطباعة: —</span>
              <span>{printCriteria}</span>
            </div>
          </div>

          <div className="page-heading">
            <div>
              <div className="eyebrow">
                <span>{todayDisplay}</span>
                <span className="eyebrow-divider">·</span>
                <span>{activeCourt}</span>
              </div>
              <h1>
                {activePage === 'dashboard'
                  ? `مساحة عمل ${currentUser?.username || roleLabel}`
                  : PAGE_TITLES[activePage]}
              </h1>
              {activePage === 'dashboard' && (
                <p className="page-subtitle">ملخص سير القضايا وجلسات المحكمة وحركة الملفات اليوم.</p>
              )}
            </div>

            {activePage !== 'settings' && (
              (activePage === 'sessions' && canManageSessions) ||
              (activePage !== 'sessions' && canCreateCase)
            ) && (
              <button
                type="button"
                className="button-primary"
                onClick={() => setModal(activePage === 'sessions' ? { type: 'session' } : { type: 'case' })}
              >
                <Plus size={17} />{activePage === 'sessions' ? 'جدولة جلسة' : 'قيد قضية جديدة'}
              </button>
            )}
          </div>

          {activePage === 'dashboard' && (
            <Dashboard
              cases={cases}
              sessions={sessions}
              activeCourt={activeCourt}
              onNavigate={setActivePage}
              onSelect={setSelectedId}
              canCreateCase={canCreateCase}
              canManageSessions={canManageSessions}
              canViewReports={canViewReports}
              onNewCase={() => setModal({ type: 'case' })}
              onScheduleSession={() => setModal({ type: 'session' })}
            />
          )}

          {activePage === 'cases' && (
            <CasesPage
              cases={filteredCases}
              search={search}
              setSearch={(value) => { setSearch(value); setActiveQueryId('') }}
              statusFilter={statusFilter}
              setStatusFilter={(value) => { setStatusFilter(value); setActiveQueryId('') }}
              caseSort={caseSort}
              setCaseSort={(value) => { setCaseSort(value); setActiveQueryId('') }}
              workflowStages={workflowStages}
              savedQueries={savedQueries}
              activeQueryId={activeQueryId}
              onApplyQuery={applySavedQuery}
              customFields={managedCustomFields}
              visibleColumns={visibleColumns}
              onSelect={setSelectedId}
              onEditCase={(item) => setModal({ type: 'edit-case', caseId: item.id })}
              canCreateCase={canCreateCase}
              canEditCase={canEditCase}
              onNewCase={() => setModal({ type: 'case' })}
              onResetFilters={resetCaseFilters}
            />
          )}

          {activePage === 'sessions' && (
            <SessionsPage
              sessions={sessions}
              activeCourt={activeCourt}
              onSelect={(id) => setSelectedId(id)}
              onSchedule={() => setModal({ type: 'session' })}
              onEditSession={(session) => setModal({ type: 'session', session })}
              onUpdateSessionStatus={updateSessionStatus}
              onDeleteSession={deleteSession}
              canManageSessions={canManageSessions}
            />
          )}

          {activePage === 'locations' && (
            <LocationsPage
              cases={cases}
              activeCourt={activeCourt}
              holderFilter={holderFilter}
              setHolderFilter={setHolderFilter}
              locationSort={locationSort}
              setLocationSort={setLocationSort}
              onMove={moveFile}
              onSelect={setSelectedId}
              canMoveFiles={canMoveFiles}
            />
          )}

          {activePage === 'chat' && (
            <ChatPage
              currentUser={currentUser}
              chatUsers={chatUsers}
              onlineUserIds={onlineUserIds}
              realtimeConnected={realtimeConnected}
              roomType={chatRoomType}
              selectedPeerId={chatSelectedPeerId}
              messages={chatMessages}
              loadingMessages={loadingChatMessages}
              syncedNotifications={syncedNotifications}
              onSelectPublicRoom={() => {
                setChatRoomType('public')
                setChatSelectedPeerId(null)
              }}
              onSelectPrivatePeer={(peerId) => {
                setChatRoomType('private')
                setChatSelectedPeerId(peerId)
              }}
              onRefreshUsers={loadChatUsers}
              onSendMessage={handleSendChatMessage}
              onNotify={notify}
            />
          )}

          {activePage === 'reports' && canViewReports && (
            <ReportsPage
              cases={cases}
              sessions={sessions}
              courts={courts}
              reportOptions={reportOptions}
              workflowStages={workflowStages}
              reportFilter={reportFilter}
              setReportFilter={setReportFilter}
              onExport={exportReport}
            />
          )}

          {activePage === 'reports' && !canViewReports && (
            <AccessNotice
              title="صلاحية التقارير غير مفعلة"
              description="لا يملك حسابك صلاحية عرض التقارير والتصدير. يمكن تعديل الصلاحيات من لوحة التحكم."
            />
          )}

          {activePage === 'settings' && canOpenControlPanel && availableControlPanelTabs.length > 0 && (
            <SettingsPage
              settingsTab={settingsTab}
              setSettingsTab={setSettingsTab}
              permissions={permissions}
              currentUserId={currentUser?.id}
              onCurrentUserUpdated={(updatedUser) => {
                setCurrentUser(updatedUser)
                setRole(updatedUser.role)
              }}
              cases={cases}
              activeCourt={activeCourt}
              onSelect={setSelectedId}
              onEditCase={(item) => setModal({ type: 'edit-case', caseId: item.id })}
              onNewCase={() => setModal({ type: 'case' })}
              customFields={managedCustomFields}
              onAddCustomField={addCustomField}
              onRenameCustomField={renameCustomField}
              onRemoveCustomField={removeCustomField}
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

          {activePage === 'settings' && (!canOpenControlPanel || availableControlPanelTabs.length === 0) && (
            <AccessNotice />
          )}
        </main>

        <footer className="workspace-footer">
          <span className="workspace-copyright">
            نظام حركة ملفات محكمة حجة الابتدائية فكرة أ/مراد الشمري وأ/ أسامة البشاري تصميم وإعداد م/ ابراهيم زهير
          </span>
          <span>{activeCourt} · <span className="tabular-nums">نسخة 1.0</span></span>
        </footer>
      </div>

      {selectedCase && (
        <CaseDrawer
          key={selectedCase.id}
          item={selectedCase}
          role={effectiveRole}
          permissions={permissions}
          workflowStages={workflowStages}
          customFields={managedCustomFields}
          onClose={() => setSelectedId(null)}
          onUpdate={updateCase}
          onMove={moveFile}
          onWorkflowChange={recordWorkflowStage}
          onEdit={() => setModal({ type: 'edit-case', caseId: selectedCase.id })}
          onDelete={deleteCase}
          onNotify={notify}
        />
      )}

      {modal?.type === 'case' && canCreateCase && (
        <CaseModal
          onClose={() => setModal(null)}
          onSave={saveCase}
          caseTypes={caseTypes}
          courts={courts}
          departments={departments}
          workflowStages={workflowStages}
          customFields={managedCustomFields}
          onAddField={canManageFields ? addCustomField : undefined}
          existingCases={cases}
          activeCourt={activeCourt}
        />
      )}

      {modal?.type === 'edit-case' && canEditCase && (() => {
        const editingCase = cases.find((entry) => entry.id === modal.caseId) || selectedCase
        if (!editingCase) return null
        return (
          <CaseModal
            key={editingCase.id}
            item={editingCase}
            onClose={() => setModal(null)}
            onSave={saveCase}
            caseTypes={caseTypes}
            courts={courts}
            departments={departments}
            workflowStages={workflowStages}
            customFields={managedCustomFields}
            onAddField={canManageFields ? addCustomField : undefined}
            existingCases={cases}
            activeCourt={activeCourt}
          />
        )
      })()}

      {modal?.type === 'session' && canManageSessions && (
        <SessionModal
          cases={scopeByCourt(cases, activeCourt).length > 0 ? scopeByCourt(cases, activeCourt) : cases}
          session={modal.session}
          onClose={() => setModal(null)}
          onSave={saveSession}
          onNewCase={canCreateCase ? () => setModal({ type: 'case' }) : undefined}
        />
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <span><Check size={15} /></span>
          {toast}
        </div>
      )}
    </div>
  )
}

export default App
