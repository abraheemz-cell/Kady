import { Preferences } from '@capacitor/preferences'
import { deleteLocalUser, getLocalBootstrapStatus, createLocalFirstAdmin, createLocalUser, listLocalUsers, loginLocal, logoutLocal, restoreLocalSession, updateLocalUser } from './localAuth.js'
import { getLocalValue, removeLocalValue, setLocalValue } from './localDatabase.js'

const tokenKey = 'qadaa-api-session'
const endpointKey = 'qadaa-server-endpoint'
const defaultApiBase = (import.meta.env?.VITE_API_BASE_URL || '/api').replace(/\/$/, '')

export function getServerEndpoint() {
  return getLocalValue(endpointKey) ?? defaultApiBase
}

export function isLocalMode() {
  return getServerEndpoint() === ''
}

export function configureServerEndpoint(value) {
  const endpoint = value.trim().replace(/\/+$/, '')
  if (endpoint && endpoint !== '/api') {
    let parsed
    try {
      parsed = new URL(endpoint)
    } catch {
      throw new Error('أدخل عنواناً صالحاً للخادم.')
    }
    const localHost = ['localhost', '127.0.0.1'].includes(parsed.hostname)
    if ((parsed.protocol !== 'https:' && !(localHost && parsed.protocol === 'http:')) || !parsed.pathname.replace(/\/$/, '').endsWith('/api') || parsed.search || parsed.hash) {
      throw new Error('يجب أن يستخدم عنوان الخادم HTTPS وينتهي مساره بـ /api.')
    }
  }
  setLocalValue(endpointKey, endpoint)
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

export async function loginWithGoogle(idToken) {
  const result = await request('/auth/google', {
    method: 'POST',
    body: JSON.stringify({ idToken }),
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