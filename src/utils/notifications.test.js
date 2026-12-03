import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_NOTIFICATION_PREFS,
  buildCourtAlerts,
  computeScheduledSessionReminders,
  diffNewAlertTriggers,
  formatSystemNotificationPayload,
  getBrowserSettingsGuidance,
  isSyncedNotificationEnabled,
  mergeSyncedAndCourtAlerts,
  normalizeNotificationPrefs,
} from './notifications.js'

test('normalizes notification preferences safely within bounds', () => {
  const normalized = normalizeNotificationPrefs({
    phoneEnabled: false,
    remindDaysBefore: 99,
    notifyUrgent: false,
  })
  assert.equal(normalized.phoneEnabled, false)
  assert.equal(normalized.remindDaysBefore, DEFAULT_NOTIFICATION_PREFS.remindDaysBefore)
  assert.equal(normalized.notifyUrgent, false)
  assert.equal(normalized.notifySessions, true)
})

test('builds prioritized alerts for today sessions, upcoming window, judgment cases, and urgent cases', () => {
  const now = new Date('2026-12-02T08:00:00')
  const cases = [
    { id: 'ق م 1/2026', subject: 'نزاع تجاري', court: 'محكمة غرب الأمانة', status: 'للحكم', priority: 'عادي', session: '2026-12-02' },
    { id: 'ق م 2/2026', subject: 'أمر على عريضة', court: 'محكمة غرب الأمانة', status: 'منظورة', priority: 'عاجل', session: '2026-12-03' },
    { id: 'ق م 3/2026', subject: 'ملف منتهي', court: 'محكمة غرب الأمانة', status: 'مكتملة', priority: 'عاجل', session: '2026-12-01' },
  ]
  const sessions = [
    { id: 's1', caseId: 'ق م 1/2026', date: '2026-12-02', time: '09:30', subject: 'نزاع تجاري', court: 'محكمة غرب الأمانة', room: 'الدائرة التجارية', status: 'قادمة' },
    { id: 's2', caseId: 'ق م 2/2026', date: '2026-12-03', time: '10:00', subject: 'أمر على عريضة', court: 'محكمة غرب الأمانة', room: 'الدائرة المدنية', status: 'قادمة' },
    { id: 's3', caseId: 'ق م 3/2026', date: '2026-12-08', time: '11:00', subject: 'بعيدة', court: 'محكمة غرب الأمانة', room: 'الدائرة المدنية', status: 'قادمة' },
  ]

  const alerts = buildCourtAlerts(cases, sessions, 'جميع المحاكم', { remindDaysBefore: 1 }, ['judgment-ق م 1/2026'], now)
  assert.equal(alerts.length, 4)
  assert.equal(alerts[0].id, 'session-today-s1-2026-12-02')
  assert.equal(alerts[0].read, false)
  assert.ok(alerts.some((item) => item.id === 'session-upcoming-s2-2026-12-03'))
  assert.ok(!alerts.some((item) => item.id.includes('s3')))
  const dismissedJudgment = alerts.find((item) => item.id === 'judgment-ق م 1/2026')
  assert.equal(dismissedJudgment.read, true)
})

test('diffs only new unread alerts and formats deterministic phone payloads', () => {
  const alerts = [
    { id: 'a1', title: 'جلسة اليوم', detail: 'تفاصيل 1', caseId: 'ق م 1/2026', read: false },
    { id: 'a2', title: 'حكم', detail: 'تفاصيل 2', caseId: 'ق م 2/2026', read: true },
    { id: 'a3', title: 'عاجل', detail: 'تفاصيل 3', caseId: 'ق م 3/2026', read: false },
  ]
  const pending = diffNewAlertTriggers(['a1'], alerts)
  assert.equal(pending.length, 1)
  assert.equal(pending[0].id, 'a3')

  const payload = formatSystemNotificationPayload(pending[0])
  assert.equal(payload.title, 'نظام القضايا · عاجل')
  assert.equal(payload.caseId, 'ق م 3/2026')
  assert.ok(payload.numericId > 0)
})

test('schedules native session reminders cleanly ahead of future hearings', () => {
  const now = new Date('2026-12-02T08:00:00')
  const sessions = [
    { id: 's-future', caseId: 'ق م 10/2026', date: '2026-12-05', time: '09:00', subject: 'دعوى عقار', court: 'محكمة غرب', room: 'الأولى', status: 'قادمة' },
    { id: 's-cancelled', caseId: 'ق م 11/2026', date: '2026-12-05', time: '10:00', subject: 'ملغاة', court: 'محكمة غرب', room: 'الأولى', status: 'ملغاة' },
  ]
  const scheduled = computeScheduledSessionReminders(sessions, { phoneEnabled: true, remindDaysBefore: 1, notifySessions: true }, now)
  assert.equal(scheduled.length, 2)
  assert.ok(scheduled.every((entry) => entry.at.getTime() > now.getTime()))
})

test('builds tailored notification settings guidance for native Android, mobile, and desktop browsers', () => {
  const nativeGuide = getBrowserSettingsGuidance({ isNative: true })
  assert.equal(nativeGuide.platform, 'native-android')
  assert.equal(nativeGuide.canOpenNativeSettings, true)

  const androidGuide = getBrowserSettingsGuidance({ userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile' })
  assert.equal(androidGuide.platform, 'android-web')
  assert.ok(androidGuide.steps.length >= 2)

  const chromeDesktop = getBrowserSettingsGuidance({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0' })
  assert.equal(chromeDesktop.platform, 'desktop-chrome')
  assert.equal(chromeDesktop.settingsUrl, 'chrome://settings/content/notifications')

  const edgeDesktop = getBrowserSettingsGuidance({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/130.0.0.0' })
  assert.equal(edgeDesktop.platform, 'desktop-edge')
  assert.equal(edgeDesktop.settingsUrl, 'edge://settings/content/notifications')
})

test('filters and merges synced chat and workspace notifications with court alerts', () => {
  const courtAlerts = [
    { id: 'c1', type: 'session', priority: 'high', title: 'جلسة اليوم', detail: 'تفاصيل', caseId: '1', read: false },
  ]
  const synced = [
    { id: 's1', category: 'chat_public', title: 'رسالة عامة', body: 'مرحباً', chatRoomType: 'public', read: false, createdAt: '2026-12-03T10:00:00Z' },
    { id: 's2', category: 'chat_private', title: 'رسالة خاصة', body: 'عاجل', chatRoomType: 'private', chatPeerId: 2, read: false, createdAt: '2026-12-03T10:05:00Z' },
    { id: 's3', category: 'workspace', title: 'تحديث قضية', body: 'بواسطة أحمد', caseId: '1', read: true, createdAt: '2026-12-03T09:00:00Z' },
  ]
  assert.equal(isSyncedNotificationEnabled(synced[0], { notifyPublicChat: false }), false)
  assert.equal(isSyncedNotificationEnabled(synced[1], { notifyPrivateChat: true }), true)

  const merged = mergeSyncedAndCourtAlerts(courtAlerts, synced, {
    notifyPublicChat: false,
    notifyPrivateChat: true,
    notifyWorkspaceSync: true,
  })
  assert.deepEqual(merged.map((m) => m.id), ['s2', 'c1', 's3'])
  assert.equal(merged[0].type, 'chat-private')
})


