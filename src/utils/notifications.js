import { scopeByCourt } from './caseLogic.js'
import { formatDate, getTodayIso, shiftDateIso } from './dateUtils.js'

export const DEFAULT_NOTIFICATION_PREFS = {
  phoneEnabled: true,
  remindDaysBefore: 1,
  notifySessions: true,
  notifyJudgments: true,
  notifyUrgent: true,
  notifyUpdates: true,
  notifyPublicChat: true,
  notifyPrivateChat: true,
  notifyWorkspaceSync: true,
  vibrate: true,
}

export function normalizeNotificationPrefs(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_NOTIFICATION_PREFS }
  }
  const parsedDays = Number.parseInt(raw.remindDaysBefore, 10)
  return {
    phoneEnabled: typeof raw.phoneEnabled === 'boolean' ? raw.phoneEnabled : DEFAULT_NOTIFICATION_PREFS.phoneEnabled,
    remindDaysBefore: Number.isFinite(parsedDays) && parsedDays >= 0 && parsedDays <= 3 ? parsedDays : DEFAULT_NOTIFICATION_PREFS.remindDaysBefore,
    notifySessions: typeof raw.notifySessions === 'boolean' ? raw.notifySessions : DEFAULT_NOTIFICATION_PREFS.notifySessions,
    notifyJudgments: typeof raw.notifyJudgments === 'boolean' ? raw.notifyJudgments : DEFAULT_NOTIFICATION_PREFS.notifyJudgments,
    notifyUrgent: typeof raw.notifyUrgent === 'boolean' ? raw.notifyUrgent : DEFAULT_NOTIFICATION_PREFS.notifyUrgent,
    notifyUpdates: typeof raw.notifyUpdates === 'boolean' ? raw.notifyUpdates : DEFAULT_NOTIFICATION_PREFS.notifyUpdates,
    notifyPublicChat: typeof raw.notifyPublicChat === 'boolean' ? raw.notifyPublicChat : DEFAULT_NOTIFICATION_PREFS.notifyPublicChat,
    notifyPrivateChat: typeof raw.notifyPrivateChat === 'boolean' ? raw.notifyPrivateChat : DEFAULT_NOTIFICATION_PREFS.notifyPrivateChat,
    notifyWorkspaceSync: typeof raw.notifyWorkspaceSync === 'boolean' ? raw.notifyWorkspaceSync : DEFAULT_NOTIFICATION_PREFS.notifyWorkspaceSync,
    vibrate: typeof raw.vibrate === 'boolean' ? raw.vibrate : DEFAULT_NOTIFICATION_PREFS.vibrate,
  }
}

export function hashAlertNumericId(input) {
  let hash = 0
  const str = String(input || '')
  for (let i = 0; i < str.length; i += 1) {
    hash = ((hash * 31) + str.charCodeAt(i)) % 2147483000
  }
  return Math.max(1, Math.abs(hash))
}

export function buildCourtAlerts(
  cases = [],
  sessions = [],
  activeCourt = 'جميع المحاكم',
  rawPrefs = DEFAULT_NOTIFICATION_PREFS,
  dismissedIds = [],
  now = new Date(),
) {
  const prefs = normalizeNotificationPrefs(rawPrefs)
  const dismissedSet = new Set(Array.isArray(dismissedIds) ? dismissedIds : [])
  const today = getTodayIso(now)
  const horizonDate = shiftDateIso(today, prefs.remindDaysBefore)
  const scopedCases = scopeByCourt(cases, activeCourt)
  const scopedSessions = scopeByCourt(sessions, activeCourt)
  const alerts = []
  const seenKeys = new Set()

  if (prefs.notifySessions) {
    const activeSessions = scopedSessions
      .filter((session) => session.date && session.status !== 'ملغاة' && session.status !== 'منعقدة')
      .filter((session) => session.date >= today && session.date <= horizonDate)
      .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))

    for (const session of activeSessions) {
      const isToday = session.date === today
      const id = `${isToday ? 'session-today' : 'session-upcoming'}-${session.id}-${session.date}`
      if (seenKeys.has(id)) continue
      seenKeys.add(id)
      alerts.push({
        id,
        type: 'session',
        priority: isToday ? 'high' : 'medium',
        title: isToday
          ? `جلسة اليوم · ${session.time || '09:00'}`
          : `جلسة قادمة · ${formatDate(session.date)} (${session.time || '09:00'})`,
        detail: `${session.subject} (${session.room || session.court})`,
        caseId: session.caseId,
        date: session.date,
        read: dismissedSet.has(id),
      })
    }
  }

  if (prefs.notifyJudgments) {
    for (const item of scopedCases) {
      if (item.status === 'للحكم') {
        const id = `judgment-${item.id}`
        if (seenKeys.has(id)) continue
        seenKeys.add(id)
        alerts.push({
          id,
          type: 'judgment',
          priority: 'high',
          title: `محجوزة للحكم · ${item.id}`,
          detail: item.subject,
          caseId: item.id,
          date: item.session || today,
          read: dismissedSet.has(id),
        })
      }
    }
  }

  if (prefs.notifyUrgent) {
    for (const item of scopedCases) {
      if (item.priority === 'عاجل' && item.status !== 'مكتملة') {
        const id = `urgent-${item.id}-${item.status}`
        if (seenKeys.has(id)) continue
        seenKeys.add(id)
        alerts.push({
          id,
          type: 'urgent',
          priority: 'medium',
          title: `قضية عاجلة · ${item.id}`,
          detail: `${item.subject} (${item.status})`,
          caseId: item.id,
          date: item.session || today,
          read: dismissedSet.has(id),
        })
      }
    }
  }

  const priorityRank = { high: 0, medium: 1, low: 2 }
  alerts.sort((a, b) => {
    if (a.read !== b.read) return a.read ? 1 : -1
    const rankDiff = (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2)
    if (rankDiff !== 0) return rankDiff
    return String(a.date || '').localeCompare(String(b.date || ''))
  })

  return alerts.slice(0, 20)
}

export function diffNewAlertTriggers(alreadyPushedIds = [], alerts = []) {
  const pushedSet = new Set(Array.isArray(alreadyPushedIds) ? alreadyPushedIds : [])
  return alerts.filter((alert) => !alert.read && !pushedSet.has(alert.id))
}

export function pruneDeletedCaseAlertIds(alertIds = [], caseId = '', removedSessionIds = []) {
  const targetCaseId = String(caseId || '')
  const sessionIds = Array.isArray(removedSessionIds) ? removedSessionIds.filter(Boolean) : []
  if (!Array.isArray(alertIds) || alertIds.length === 0) return []
  return alertIds.filter((id) => {
    const value = String(id || '')
    if (targetCaseId && (value === `judgment-${targetCaseId}` || value.startsWith(`urgent-${targetCaseId}-`))) {
      return false
    }
    for (const sessionId of sessionIds) {
      if (value.startsWith(`session-today-${sessionId}-`) || value.startsWith(`session-upcoming-${sessionId}-`)) {
        return false
      }
    }
    return true
  })
}

export function isSyncedNotificationEnabled(notification, rawPrefs = DEFAULT_NOTIFICATION_PREFS) {
  if (!notification) return false
  const prefs = normalizeNotificationPrefs(rawPrefs)
  if (notification.category === 'chat_public') return prefs.notifyPublicChat
  if (notification.category === 'chat_private') return prefs.notifyPrivateChat
  if (notification.category === 'workspace') return prefs.notifyWorkspaceSync
  return true
}

export function mergeSyncedAndCourtAlerts(
  courtAlerts = [],
  syncedNotifications = [],
  rawPrefs = DEFAULT_NOTIFICATION_PREFS,
) {
  const prefs = normalizeNotificationPrefs(rawPrefs)
  const mappedSynced = (Array.isArray(syncedNotifications) ? syncedNotifications : [])
    .filter((item) => isSyncedNotificationEnabled(item, prefs))
    .map((item) => ({
      id: item.id,
      source: 'synced',
      category: item.category,
      type: item.category === 'chat_private'
        ? 'chat-private'
        : item.category === 'chat_public'
          ? 'chat-public'
          : 'workspace',
      priority: item.category === 'chat_private' ? 'high' : 'medium',
      title: item.title,
      detail: item.body || item.senderName || '',
      caseId: item.caseId || '',
      chatRoomType: item.chatRoomType || null,
      chatPeerId: item.chatPeerId || null,
      senderName: item.senderName || '',
      createdAt: item.createdAt || '',
      read: Boolean(item.read),
    }))

  const combined = [...mappedSynced, ...(Array.isArray(courtAlerts) ? courtAlerts : [])]
  const priorityRank = { high: 0, medium: 1, low: 2 }
  combined.sort((a, b) => {
    if (a.read !== b.read) return a.read ? 1 : -1
    if (a.source === 'synced' && b.source === 'synced') {
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    }
    if (a.source === 'synced' && b.source !== 'synced') return -1
    if (a.source !== 'synced' && b.source === 'synced') return 1
    const rankDiff = (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2)
    if (rankDiff !== 0) return rankDiff
    return String(a.date || '').localeCompare(String(b.date || ''))
  })

  return combined.slice(0, 40)
}

export function formatSystemNotificationPayload(alert) {
  return {
    id: alert.id,
    numericId: hashAlertNumericId(alert.id),
    title: `نظام القضايا · ${alert.title}`,
    body: alert.detail || alert.body || 'تحديث مهم في سجل المحكمة',
    tag: alert.id,
    caseId: alert.caseId || '',
    chatRoomType: alert.chatRoomType || '',
    chatPeerId: alert.chatPeerId ? String(alert.chatPeerId) : '',
  }
}

export function computeScheduledSessionReminders(sessions = [], rawPrefs = DEFAULT_NOTIFICATION_PREFS, now = new Date()) {
  const prefs = normalizeNotificationPrefs(rawPrefs)
  if (!prefs.phoneEnabled || !prefs.notifySessions) return []
  const nowMs = now.getTime()
  const reminders = []

  for (const session of sessions) {
    if (!session?.date || session.status === 'ملغاة' || session.status === 'منعقدة') continue
    const [year, month, day] = session.date.split('-').map(Number)
    if (!year || !month || !day) continue

    const dayMorning = new Date(year, month - 1, day, 7, 30, 0)
    if (dayMorning.getTime() > nowMs) {
      reminders.push({
        id: hashAlertNumericId(`sched-today-${session.id}-${session.date}`),
        title: `تذكير بجلسة اليوم · ${session.time || '09:00'}`,
        body: `${session.subject} (${session.room || session.court})`,
        at: dayMorning,
        caseId: session.caseId,
      })
    }

    if (prefs.remindDaysBefore > 0) {
      const leadDateIso = shiftDateIso(session.date, -prefs.remindDaysBefore)
      const [ly, lm, ld] = leadDateIso.split('-').map(Number)
      const leadTime = new Date(ly, lm - 1, ld, 9, 0, 0)
      if (leadTime.getTime() > nowMs) {
        reminders.push({
          id: hashAlertNumericId(`sched-lead-${session.id}-${leadDateIso}`),
          title: `تذكير بجلسة بعد ${prefs.remindDaysBefore === 1 ? 'يوم' : `${prefs.remindDaysBefore} أيام`}`,
          body: `${session.subject} بتاريخ ${formatDate(session.date)} الساعة ${session.time || '09:00'}`,
          at: leadTime,
          caseId: session.caseId,
        })
      }
    }
  }

  return reminders.slice(0, 40)
}

export function getBrowserSettingsGuidance({ userAgent = '', isNative = false, isStandalone = false } = {}) {
  const ua = String(userAgent || '').toLowerCase()

  if (isNative) {
    return {
      platform: 'native-android',
      canOpenNativeSettings: true,
      title: 'إعدادات إشعارات التطبيق على الهاتف',
      steps: [
        'انتقل إلى إعدادات التطبيق ثم «الإشعارات» وفعّل خيار السماح بالإشعارات.',
        'فعّل قناة «تنبيهات المحكمة والجلسات» لضمان وصول تذكيرات الجلسات.',
        'بعد التفعيل عُد للتطبيق وسيتم تحديث الحالة تلقائياً.',
      ],
      settingsUrl: '',
    }
  }

  if (/iphone|ipad|ipod/.test(ua)) {
    return {
      platform: 'ios',
      canOpenNativeSettings: false,
      title: 'تفعيل الإشعارات على iPhone / iPad',
      steps: isStandalone
        ? [
            'افتح تطبيق «الإعدادات» في هاتفك ثم اختر «الإشعارات».',
            'اختر «نظام القضايا» من قائمة التطبيقات وفعّل «السماح بالإشعارات».',
            'عُد إلى التطبيق واضغط «إعادة فحص الإذن».',
          ]
        : [
            'اضغط زر المشاركة في Safari ثم اختر «إضافة إلى الشاشة الرئيسية».',
            'افتح التطبيق من الشاشة الرئيسية وفعّل الإشعارات عند الطلب.',
            'يمكنك مراجعة الإذن لاحقاً من الإعدادات > الإشعارات > نظام القضايا.',
          ],
      settingsUrl: '',
    }
  }

  if (/android/.test(ua)) {
    return {
      platform: 'android-web',
      canOpenNativeSettings: false,
      title: 'تفعيل الإشعارات على هاتف أندرويد',
      steps: [
        'اضغط على أيقونة الإعدادات أو القفل بجانب شريط عنوان الموقع أعلى المتصفح.',
        'اختر «الأذونات» ثم «الإشعارات» وحوّلها إلى «سماح».',
        'تأكد أيضاً من تفعيل إشعارات المتصفح في: إعدادات الهاتف > التطبيقات > الإشعارات.',
      ],
      settingsUrl: '',
    }
  }

  if (/edg\//.test(ua)) {
    return {
      platform: 'desktop-edge',
      canOpenNativeSettings: false,
      title: 'تفعيل الإشعارات في متصفح Edge على الكمبيوتر',
      steps: [
        'انقر على أيقونة القفل أو الإعدادات بجانب عنوان الموقع أعلى المتصفح واختر «سماح» للإشعارات.',
        'أو انسخ رابط إعدادات الإشعارات أدناه والصقه في شريط العنوان لفتح صفحة الإذن مباشرة.',
        'تأكد من تفعيل إشعارات النظام في إعدادات Windows أو macOS.',
      ],
      settingsUrl: 'edge://settings/content/notifications',
    }
  }

  if (/firefox/.test(ua)) {
    return {
      platform: 'desktop-firefox',
      canOpenNativeSettings: false,
      title: 'تفعيل الإشعارات في متصفح Firefox على الكمبيوتر',
      steps: [
        'انقر على أيقونة الأذونات أو القفل يسار شريط العنوان وأزل الحظر عن «إرسال الإشعارات».',
        'أو افتح إعدادات الخصوصية والأمان من الرابط أدناه وغيّر إذن هذا الموقع إلى «سماح».',
        'تأكد من تفعيل إشعارات المتصفح في إعدادات الكمبيوتر.',
      ],
      settingsUrl: 'about:preferences#privacy',
    }
  }

  if (/safari/.test(ua) && !/chrome|chromium|crios|fxios/.test(ua)) {
    return {
      platform: 'desktop-safari',
      canOpenNativeSettings: false,
      title: 'تفعيل الإشعارات في Safari على Mac',
      steps: [
        'من شريط القوائم اختر Safari > الإعدادات > المواقع الإلكترونية > الإشعارات.',
        'غيّر حالة هذا الموقع إلى «سماح»، وتأكد من إشعارات Safari في إعدادات النظام.',
        'عُد هنا واضغط «إعادة فحص الإذن».',
      ],
      settingsUrl: '',
    }
  }

  return {
    platform: 'desktop-chrome',
    canOpenNativeSettings: false,
    title: 'تفعيل الإشعارات في المتصفح على الكمبيوتر',
    steps: [
      'انقر على أيقونة الإعدادات أو القفل بجانب شريط العنوان ثم فعّل خيار «الإشعارات».',
      'أو انسخ رابط إعدادات إشعارات المتصفح أدناه والصقه في تبويب جديد لتغيير الإذن إلى «سماح».',
      'تأكد من عدم تفعيل وضع «عدم الإزعاج» في إعدادات الكمبيوتر.',
    ],
    settingsUrl: 'chrome://settings/content/notifications',
  }
}

