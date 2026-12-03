import { Capacitor, registerPlugin } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import {
  computeScheduledSessionReminders,
  getBrowserSettingsGuidance,
  hashAlertNumericId,
} from './notifications.js'

const NotificationSettings = registerPlugin('NotificationSettings')
let serviceWorkerRegistrationPromise = null

export function isNativeMobilePlatform() {
  try {
    return Capacitor.isNativePlatform()
  } catch {
    return false
  }
}

export async function registerNotificationServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || isNativeMobilePlatform()) {
    return null
  }
  if (!serviceWorkerRegistrationPromise) {
    serviceWorkerRegistrationPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .catch(() => null)
  }
  return serviceWorkerRegistrationPromise
}

async function resolveWebNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported'
  }
  let permission = window.Notification.permission || 'default'
  if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
    try {
      const status = await navigator.permissions.query({ name: 'notifications' })
      if (status?.state === 'granted') {
        permission = 'granted'
      } else if (status?.state === 'denied') {
        permission = 'denied'
      } else if (status?.state === 'prompt' && permission === 'denied') {
        permission = 'default'
      }
    } catch {
      // Ignore Permissions API unsupported errors (e.g. older Safari)
    }
  }
  return permission
}

export async function getPhoneNotificationStatus() {
  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : ''
  const isIOS = /iphone|ipad|ipod/.test(userAgent)
  const isStandalone = typeof window !== 'undefined' && (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator?.standalone === true
  )

  if (isNativeMobilePlatform()) {
    try {
      const status = await LocalNotifications.checkPermissions()
      return {
        supported: true,
        mode: 'native',
        permission: status.display === 'granted' ? 'granted' : status.display === 'denied' ? 'denied' : 'default',
        isIOS,
        isStandalone: true,
        needsHomeScreenForIOS: false,
      }
    } catch {
      return {
        supported: false,
        mode: 'native',
        permission: 'unsupported',
        isIOS,
        isStandalone: true,
        needsHomeScreenForIOS: false,
      }
    }
  }

  const webSupported = typeof window !== 'undefined' && 'Notification' in window
  if (!webSupported) {
    return {
      supported: false,
      mode: 'unsupported',
      permission: 'unsupported',
      isIOS,
      isStandalone,
      needsHomeScreenForIOS: isIOS && !isStandalone,
    }
  }

  const permission = await resolveWebNotificationPermission()
  return {
    supported: true,
    mode: 'web',
    permission,
    isIOS,
    isStandalone,
    needsHomeScreenForIOS: isIOS && !isStandalone,
  }
}

export async function requestPhoneNotificationAccess() {
  if (isNativeMobilePlatform()) {
    try {
      const result = await LocalNotifications.requestPermissions()
      const granted = result.display === 'granted'
      if (granted) {
        try {
          await LocalNotifications.createChannel({
            id: 'court-alerts',
            name: 'تنبيهات المحكمة والجلسات',
            description: 'إشعارات مواعيد الجلسات والقضايا العاجلة والمحجوزة للحكم',
            importance: 4,
            visibility: 1,
            vibration: true,
          })
        } catch {
          // Channel creation can safely no-op on iOS or older Android APIs
        }
      }
      return {
        granted,
        permission: granted ? 'granted' : result.display === 'denied' ? 'denied' : 'default',
      }
    } catch {
      return { granted: false, permission: 'denied' }
    }
  }

  await registerNotificationServiceWorker()
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { granted: false, permission: 'unsupported' }
  }

  await window.Notification.requestPermission().catch(() => 'default')
  const permission = await resolveWebNotificationPermission()
  return {
    granted: permission === 'granted',
    permission,
  }
}

export async function dispatchPhoneNotification({
  title,
  body,
  tag = 'court-alert',
  caseId = '',
  chatRoomType = '',
  chatPeerId = '',
  vibrate = true,
  onOpenCase,
  onOpenChat,
} = {}) {
  if (!title) return false

  if (isNativeMobilePlatform()) {
    try {
      const perm = await LocalNotifications.checkPermissions()
      if (perm.display !== 'granted') return false
      await LocalNotifications.schedule({
        notifications: [
          {
            id: hashAlertNumericId(`${tag}-${Date.now()}`),
            title,
            body: body || '',
            channelId: 'court-alerts',
            extra: { caseId, chatRoomType, chatPeerId },
          },
        ],
      })
      return true
    } catch {
      return false
    }
  }

  const permission = await resolveWebNotificationPermission()
  if (permission !== 'granted') {
    return false
  }

  if (vibrate && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([120, 60, 120])
    } catch {
      // Ignore browser vibration restriction without recent user gesture
    }
  }

  const options = {
    body: body || '',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    dir: 'rtl',
    lang: 'ar',
    tag,
    renotify: true,
    vibrate: vibrate ? [180, 80, 180] : undefined,
    data: { caseId, chatRoomType, chatPeerId },
  }

  try {
    const registration = await registerNotificationServiceWorker()
    if (registration && typeof registration.showNotification === 'function') {
      await registration.showNotification(title, options)
      return true
    }
  } catch {
    // Fallback below to direct Notification constructor on desktop browsers
  }

  try {
    const notice = new window.Notification(title, options)
    notice.onclick = () => {
      window.focus?.()
      if (chatRoomType && onOpenChat) {
        onOpenChat({ roomType: chatRoomType, peerId: chatPeerId })
      } else if (caseId && onOpenCase) {
        onOpenCase(caseId)
      }
      notice.close()
    }
    return true
  } catch {
    return false
  }
}

export async function syncScheduledPhoneReminders(sessions = [], prefs) {
  if (!isNativeMobilePlatform()) return
  try {
    const perm = await LocalNotifications.checkPermissions()
    if (perm.display !== 'granted') return
    const pending = await LocalNotifications.getPending()
    if (pending.notifications?.length) {
      await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) })
    }
    const items = computeScheduledSessionReminders(sessions, prefs)
    if (items.length === 0) return
    await LocalNotifications.schedule({
      notifications: items.map((item) => ({
        id: item.id,
        title: item.title,
        body: item.body,
        channelId: 'court-alerts',
        schedule: { at: item.at, allowWhileIdle: true },
        extra: { caseId: item.caseId },
      })),
    })
  } catch {
    // Ignore native scheduling failures gracefully
  }
}

export function subscribePhoneNotificationClicks(onOpenNotification) {
  if (typeof window === 'undefined') return () => {}

  const cleanups = []

  if ('serviceWorker' in navigator && !isNativeMobilePlatform()) {
    const handleMessage = (event) => {
      if (event.data?.type === 'OPEN_CASE' && event.data.caseId) {
        onOpenNotification({ caseId: event.data.caseId })
      } else if (event.data?.type === 'OPEN_NOTIFICATION') {
        onOpenNotification({
          caseId: event.data.caseId || '',
          chatRoomType: event.data.chatRoomType || '',
          chatPeerId: event.data.chatPeerId || '',
        })
      }
    }
    navigator.serviceWorker.addEventListener('message', handleMessage)
    cleanups.push(() => navigator.serviceWorker.removeEventListener('message', handleMessage))
  }

  if (isNativeMobilePlatform()) {
    let listenerHandle = null
    LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
      const extra = action?.notification?.extra || {}
      if (extra.caseId || extra.chatRoomType) {
        onOpenNotification({
          caseId: extra.caseId || '',
          chatRoomType: extra.chatRoomType || '',
          chatPeerId: extra.chatPeerId || '',
        })
      }
    }).then((handle) => {
      listenerHandle = handle
    }).catch(() => {})
    cleanups.push(() => {
      listenerHandle?.remove?.()
    })
  }

  return () => {
    cleanups.forEach((fn) => fn())
  }
}

export async function openDeviceNotificationSettings() {
  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : ''
  const isStandalone = typeof window !== 'undefined' && (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator?.standalone === true
  )
  const isNative = isNativeMobilePlatform()
  const guidance = getBrowserSettingsGuidance({ userAgent, isNative, isStandalone })

  if (isNative) {
    try {
      const result = await NotificationSettings.open()
      if (result?.opened) {
        return { openedNative: true, guidance }
      }
    } catch {
      // Fall back to guidance instructions if plugin invocation fails
    }
  }

  return { openedNative: false, guidance }
}

export async function refreshOrOpenNotificationSettings() {
  let status = await getPhoneNotificationStatus()

  if (status.permission === 'default') {
    const req = await requestPhoneNotificationAccess()
    status = await getPhoneNotificationStatus()
    if (req.granted || status.permission === 'granted') {
      return { granted: true, status, openedNative: false, guidance: null }
    }
  }

  if (status.permission === 'granted') {
    return { granted: true, status, openedNative: false, guidance: null }
  }

  const settingsResult = await openDeviceNotificationSettings()
  return {
    granted: false,
    status,
    openedNative: settingsResult.openedNative,
    guidance: settingsResult.guidance,
  }
}

