self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const caseId = event.notification?.data?.caseId || ''
  const chatRoomType = event.notification?.data?.chatRoomType || ''
  const chatPeerId = event.notification?.data?.chatPeerId || ''

  const params = new URLSearchParams()
  if (caseId) params.set('caseId', caseId)
  if (chatRoomType) params.set('chatRoom', chatRoomType)
  if (chatPeerId) params.set('chatPeerId', chatPeerId)
  const query = params.toString()
  const targetUrl = query ? `/?${query}` : '/'

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({ type: 'OPEN_NOTIFICATION', caseId, chatRoomType, chatPeerId })
          return client.focus()
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl)
      }
      return undefined
    }),
  )
})

self.addEventListener('push', (event) => {
  if (!event.data) return
  let payload = {}
  try {
    payload = event.data.json()
  } catch {
    payload = { title: 'تنبيه من نظام القضايا', body: event.data.text() }
  }
  const title = payload.title || 'تنبيه من نظام القضايا'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body || '',
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      dir: 'rtl',
      lang: 'ar',
      tag: payload.tag || 'court-push',
      data: payload.data || {},
    }),
  )
})
