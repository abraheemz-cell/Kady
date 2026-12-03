import { Preferences } from '@capacitor/preferences'
import { deleteLocalUser, getLocalBootstrapStatus, createLocalFirstAdmin, createLocalUser, listLocalUsers, loginLocal, logoutLocal, restoreLocalSession, updateLocalUser } from './localAuth.js'
import { getLocalValue, removeLocalValue, setLocalValue } from './localDatabase.js'

const tokenKey = 'qadaa-api-session'
const endpointKey = 'qadaa-server-endpoint'
const defaultApiBase = (import.meta.env?.VITE_API_BASE_URL || '/api').replace(/\/$/, '')

export function getServerEndpoint() {
  return getLocalValue(endpointKey) || defaultApiBase
}

export function isLocalMode() {
  return false
}

export function validateServerEndpoint(value) {
  const endpoint = String(value ?? '').trim().replace(/\/+$/, '')
  if (!endpoint || endpoint === '/api') return '/api'
  let parsed
  try {
    parsed = new URL(endpoint)
  } catch {
    throw new Error('أدخل عنواناً صالحاً للخادم (مثل /api أو رابط HTTPS ينتهي بـ /api).')
  }
  const localHost = ['localhost', '127.0.0.1'].includes(parsed.hostname)
  if ((parsed.protocol !== 'https:' && !(localHost && parsed.protocol === 'http:')) || !parsed.pathname.replace(/\/$/, '').endsWith('/api') || parsed.search || parsed.hash) {
    throw new Error('يجب أن يستخدم عنوان الخادم HTTPS وينتهي مساره بـ /api.')
  }
  return endpoint
}

export function configureServerEndpoint(value) {
  const normalized = validateServerEndpoint(value)
  if (normalized === defaultApiBase) {
    removeLocalValue(endpointKey)
  } else {
    setLocalValue(endpointKey, normalized)
  }
  return normalized
}

export async function testServerConnection(value) {
  const endpoint = validateServerEndpoint(value || getServerEndpoint())
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), 8000) : null
  try {
    const response = await fetch(`${endpoint}/health`, {
      method: 'GET',
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    })
    if (!response.ok) {
      throw new Error(`استجاب الخادم برمز خطأ (${response.status}).`)
    }
    const payload = await response.json().catch(() => null)
    if (!payload || payload.status !== 'ok') {
      throw new Error('استجابة الخادم غير مكتملة.')
    }
    const elapsed = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt))
    return { ok: true, endpoint, latencyMs: elapsed, time: payload.time }
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error('انتهت مهلة الاتصال بالخادم. تحقق من العنوان والشبكة.')
    }
    if (error instanceof Error && error.message && !error.message.includes('fetch')) {
      throw error
    }
    throw new Error('تعذر الوصول إلى الخادم المحدد. تحقق من العنوان واتصال الشبكة.')
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function request(path, options = {}) {
  const apiBase = getServerEndpoint()
  if (!apiBase) throw new Error('لم يتم تحديد خادم خارجي.')
  const { value: token } = await Preferences.get({ key: tokenKey })
  let response
  try {
    response = await fetch(`${apiBase}${path}`, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    })
  } catch {
    throw new Error('تعذر الاتصال بالخادم. تأكد من تشغيل التطبيق واتصال الشبكة.')
  }

  if (response.status === 204) return null
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(payload.error || 'تعذر الاتصال بالخادم.')
    error.status = response.status
    error.code = payload.code
    throw error
  }
  return payload
}

export function getBootstrapStatus() {
  if (isLocalMode()) return getLocalBootstrapStatus()
  return request('/auth/bootstrap')
}

export async function createFirstAdmin(username, password) {
  if (isLocalMode()) return createLocalFirstAdmin(username, password)
  const result = await request('/auth/bootstrap', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  })
  await Preferences.set({ key: tokenKey, value: result.token })
  return result
}

export async function login(username, password) {
  if (isLocalMode()) return loginLocal(username, password)
  const result = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  })
  await Preferences.set({ key: tokenKey, value: result.token })
  return result
}

export async function restoreSession() {
  if (isLocalMode()) return restoreLocalSession()
  const { value: token } = await Preferences.get({ key: tokenKey })
  if (!token) return null
  try {
    const [identity, workspace] = await Promise.all([request('/auth/me'), request('/state')])
    return { user: identity.user, ...workspace }
  } catch (error) {
    if (error.status === 401) await Preferences.remove({ key: tokenKey })
    throw error
  }
}

export function saveWorkspace(state, expectedVersion) {
  return request('/state', {
    method: 'PUT',
    body: JSON.stringify({ state, expectedVersion }),
  })
}

export function getWorkspace() {
  return request('/state')
}

export function deleteCaseRecord(caseId) {
  return request(`/cases/${encodeURIComponent(caseId)}`, { method: 'DELETE' })
}

export function listUsers() {
  if (isLocalMode()) return Promise.resolve(listLocalUsers())
  return request('/users')
}

export function createUser(username, password, role, permissions) {
  if (isLocalMode()) return createLocalUser(username, password, role, permissions)
  return request('/users', {
    method: 'POST',
    body: JSON.stringify({ username, password, role, permissions }),
  })
}

export function updateUser(id, changes) {
  if (isLocalMode()) return Promise.resolve(updateLocalUser(id, changes))
  return request(`/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(changes),
  })
}

export function deleteUser(id) {
  if (isLocalMode()) return Promise.resolve(deleteLocalUser(id))
  return request(`/users/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function logout() {
  if (isLocalMode()) {
    logoutLocal()
    return
  }
  try {
    await request('/auth/logout', { method: 'POST' })
  } finally {
    await Preferences.remove({ key: tokenKey })
  }
}

export async function getSessionToken() {
  const { value } = await Preferences.get({ key: tokenKey })
  return value || ''
}

export function getWebSocketUrl() {
  const apiBase = getServerEndpoint()
  if (!apiBase || apiBase.startsWith('/')) {
    if (typeof window === 'undefined') return 'ws://localhost:3000/ws'
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    return `${proto}//${window.location.host}/ws`
  }
  const parsed = new URL(apiBase)
  const proto = parsed.protocol === 'https:' ? 'wss:' : 'ws:'
  const prefix = parsed.pathname.replace(/\/api\/?$/, '')
  return `${proto}//${parsed.host}${prefix}/ws`
}

export function getChatUsers() {
  return request('/chat/users')
}

export function getChatMessages({ roomType = 'public', peerId = null } = {}) {
  const params = new URLSearchParams({ roomType })
  if (roomType === 'private' && peerId) {
    params.set('peerId', String(peerId))
  }
  return request(`/chat/messages?${params.toString()}`)
}

export function uploadChatAttachment({ fileName, mimeType, dataBase64 }) {
  return request('/chat/attachments', {
    method: 'POST',
    body: JSON.stringify({ fileName, mimeType, dataBase64 }),
  })
}

export function sendChatMessage({ roomType = 'public', recipientId = null, body = '', attachmentIds = [] }) {
  return request('/chat/messages', {
    method: 'POST',
    body: JSON.stringify({ roomType, recipientId, body, attachmentIds }),
  })
}

export async function fetchChatAttachmentBlob(attachmentId) {
  const apiBase = getServerEndpoint()
  const token = await getSessionToken()
  const response = await fetch(`${apiBase}/chat/attachments/${encodeURIComponent(attachmentId)}`, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!response.ok) {
    throw new Error('تعذر تحميل الملف المرفق.')
  }
  const blob = await response.blob()
  return { blob, url: URL.createObjectURL(blob) }
}

export function getSyncedNotifications() {
  return request('/notifications')
}

export function markSyncedNotificationRead(notificationId) {
  return request(`/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: 'POST',
  })
}

export function markAllSyncedNotificationsRead() {
  return request('/notifications/read-all', {
    method: 'POST',
  })
}
