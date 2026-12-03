import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import cors from 'cors'
import express from 'express'
import rateLimit from 'express-rate-limit'
import helmet from 'helmet'
import { authenticate, deleteSession, expireOldSessions, findSession, hashToken, provisionUser } from './auth.js'
import {
  closePool,
  createChatMessage,
  createSyncedNotification,
  deleteCaseCascade,
  deleteUserRecord,
  findUserById,
  getChatAttachmentForUser,
  getWorkspaceState,
  hasUsers,
  listChatDirectoryUsers,
  listChatMessages,
  listSyncedNotificationsForUser,
  listUsers,
  markAllSyncedNotificationsRead,
  markSyncedNotificationRead,
  recordAudit,
  replaceWorkspaceState,
  saveChatAttachment,
  updateUserRecord,
} from './cloudSqlDb.js'
import { createRealtimeHub } from './realtime.js'
import { MAX_CHAT_ATTACHMENT_BYTES, isSafeImageMime, summarizeWorkspaceMutation } from '../src/utils/chatLogic.js'
import { ROLE_LABELS, normalizePermissions } from '../src/utils/permissions.js'

const rootDir = resolve(fileURLToPath(new URL('..', import.meta.url)))
const distDir = resolve(rootDir, 'dist')
const envPort = Number(process.env.PORT)
const nginxPort = Number(process.env.NGINX_PORT || 8080)
const port = envPort && envPort !== nginxPort ? envPort : Number(process.env.DEFAULT_APP_PORT || 3000)
const app = express()
const allowedOrigins = new Set((process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000,http://localhost:8080,http://127.0.0.1:8080,http://localhost:5173,http://127.0.0.1:5173,capacitor://localhost,https://localhost').split(',').map((origin) => origin.trim()).filter(Boolean))
const stateKeys = ['cases', 'sessions', 'customFields', 'visibleColumns', 'savedQueries', 'caseTypes', 'courts', 'departments', 'workflowStages', 'reportOptions']
const editableCaseKeys = new Set(['status', 'history', 'fileHolder', 'fileMovements'])

function isAllowedOrigin(origin) {
  if (!origin || allowedOrigins.has(origin)) return true
  try {
    const parsed = new URL(origin)
    return parsed.hostname.endsWith('.run.app') || parsed.hostname.endsWith('.google.com')
  } catch {
    return false
  }
}

app.set('trust proxy', 1)
app.disable('x-powered-by')
app.use(helmet({
  contentSecurityPolicy: false,
  frameguard: false,
  crossOriginOpenerPolicy: false,
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: false,
  originAgentCluster: false,
  hsts: false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}))
app.use(cors({
  origin(origin, callback) {
    if (isAllowedOrigin(origin)) return callback(null, true)
    return callback(null, false)
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type'],
}))
app.use(express.json({ limit: '12mb' }))
let realtimeHub = null

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'محاولات دخول كثيرة. حاول بعد قليل.' },
})

function sendError(response, status, message, code) {
  response.status(status).json({ error: message, ...(code ? { code } : {}) })
}

async function requireAuth(request, response, next) {
  await expireOldSessions()
  const authorization = request.get('authorization') || ''
  const token = authorization.replace(/^Bearer\s+/, '').trim()
  if (!token) return sendError(response, 401, 'يلزم تسجيل الدخول', 'AUTH_REQUIRED')

  const user = await findSession(hashToken(token))
  if (!user) return sendError(response, 401, 'انتهت الجلسة. سجّل الدخول مجدداً.', 'SESSION_EXPIRED')
  request.user = {
    id: user.id,
    uid: user.uid,
    username: user.username,
    role: user.role,
    permissions: normalizePermissions(user.permissions_json, user.role),
  }
  request.sessionHash = hashToken(token)
  return next()
}

function validateWorkspace(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return 'بيانات مساحة العمل غير صالحة.'
  if (stateKeys.some((key) => !Array.isArray(state[key]))) return 'بنية بيانات مساحة العمل غير مكتملة.'
  if (typeof state.defaultPage !== 'string') return 'صفحة البدء غير صالحة.'
  if (state.cases.length > 50000 || state.sessions.length > 100000) return 'تجاوزت البيانات الحد المسموح.'
  if (state.cases.some((item) => !item || typeof item.id !== 'string' || typeof item.status !== 'string')) return 'تحتوي قائمة القضايا على سجل غير صالح.'
  if (new Set(state.cases.map((item) => item.id)).size !== state.cases.length) return 'توجد أرقام قضايا مكررة.'
  if (state.sessions.some((item) => !item || typeof item.id !== 'string' || typeof item.caseId !== 'string' || typeof item.date !== 'string' || typeof item.time !== 'string')) return 'تحتوي قائمة الجلسات على سجل غير صالح.'
  if (new Set(state.sessions.map((item) => item.id)).size !== state.sessions.length) return 'توجد أرقام جلسات مكررة.'
  const caseIds = new Set(state.cases.map((item) => item.id))
  if (state.sessions.some((item) => !caseIds.has(item.caseId))) return 'توجد جلسة مرتبطة بقضية غير موجودة.'
  if (state.workflowStages.length === 0 || state.workflowStages.some((stage) => typeof stage !== 'string' || !stage.trim())) return 'يجب تعريف مسار واحد صالح على الأقل.'
  if (state.cases.some((item) => !state.workflowStages.includes(item.status))) return 'تحتوي القضايا على مسار غير معرف.'
  return null
}

function validateJudgeUpdate(current, next, user) {
  for (const key of Object.keys(current)) {
    if (key !== 'cases' && JSON.stringify(current[key]) !== JSON.stringify(next[key])) {
      return 'صلاحية القاضي لا تسمح بتعديل إعدادات النظام أو الجلسات.'
    }
  }

  if (current.cases.length !== next.cases.length) return 'صلاحية القاضي لا تسمح بإضافة القضايا أو حذفها.'
  const currentById = new Map(current.cases.map((item) => [item.id, item]))
  const actorLabel = user.role === 'admin' ? 'مدير النظام' : user.role === 'clerk' ? 'أمين السر' : 'القاضي'

  for (const nextCase of next.cases) {
    const previousCase = currentById.get(nextCase.id)
    if (!previousCase) return 'صلاحية القاضي لا تسمح بتغيير معرف القضية.'
    const previousBase = { ...previousCase }
    const nextBase = { ...nextCase }
    for (const key of editableCaseKeys) {
      delete previousBase[key]
      delete nextBase[key]
    }
    if (JSON.stringify(previousBase) !== JSON.stringify(nextBase)) return 'صلاحية القاضي تقتصر على المسار والحيازة وسجلها.'
    if (!next.workflowStages.includes(nextCase.status)) return 'المسار المحدد غير معرف في النظام.'

    if (JSON.stringify(previousCase.status) !== JSON.stringify(nextCase.status)) {
      const event = nextCase.history?.[0]
      if (!event || event.by !== actorLabel || !event.recordedAt || !event.label.includes(nextCase.status)) return 'يجب تسجيل تغيير المسار في سجل القضية.'
    }

    if (JSON.stringify(previousCase.fileHolder) !== JSON.stringify(nextCase.fileHolder)) {
      const movement = nextCase.fileMovements?.[0]
      if (!movement || movement.by !== actorLabel || movement.holder !== nextCase.fileHolder) return 'يجب تسجيل تسليم الملف في سجل الحيازة.'
    }
  }

  return null
}

app.get('/api/health', (_request, response) => response.json({ status: 'ok', time: new Date().toISOString() }))

app.get('/api/auth/bootstrap', async (_request, response) => {
  try {
    const usersExist = await hasUsers()
    return response.json({ setupRequired: !usersExist })
  } catch (error) {
    return sendError(response, 500, error.message)
  }
})

app.post('/api/auth/bootstrap', loginLimiter, async (request, response) => {
  try {
    if (await hasUsers()) return sendError(response, 409, 'تم إعداد حساب المدير بالفعل.', 'SETUP_COMPLETE')

    const { username, password } = request.body ?? {}
    if (typeof username !== 'string' || typeof password !== 'string') {
      return sendError(response, 400, 'أدخل اسم المستخدم وكلمة المرور.')
    }

    const user = await provisionUser({ username, password, role: 'admin' })
    await recordAudit(user.id, 'auth.bootstrap', 'user', user.id, { role: 'admin' })
    const result = await authenticate(username, password)
    const ws = await getWorkspaceState()
    return response.json({ ...result, ...ws })
  } catch (error) {
    return sendError(response, 400, error.message)
  }
})

app.post('/api/auth/login', loginLimiter, async (request, response) => {
  const { username, password } = request.body ?? {}
  if (typeof username !== 'string' || typeof password !== 'string' || username.length > 64 || password.length > 256) {
    return sendError(response, 400, 'أدخل اسم المستخدم وكلمة المرور.')
  }

  try {
    const result = await authenticate(username, password)
    if (!result) return sendError(response, 401, 'بيانات الدخول غير صحيحة.')
    await recordAudit(result.user.id, 'auth.login', 'session', null, { role: result.user.role })
    const ws = await getWorkspaceState()
    return response.json({ ...result, ...ws })
  } catch (error) {
    return sendError(response, 500, error.message)
  }
})

app.get('/api/auth/me', requireAuth, (request, response) => response.json({ user: request.user }))

app.post('/api/auth/logout', requireAuth, async (request, response) => {
  await deleteSession(request.sessionHash)
  await recordAudit(request.user.id, 'auth.logout', 'session')
  return response.status(204).end()
})

function requireUserManager(request, response, next) {
  if (request.user.role !== 'admin' && !request.user.permissions?.manageUsers) {
    return sendError(response, 403, 'إدارة المستخدمين والصلاحيات متاحة للمخولين فقط.', 'FORBIDDEN')
  }
  return next()
}

app.get('/api/users', requireAuth, requireUserManager, async (_request, response) => {
  try {
    const userList = await listUsers()
    const users = userList.map((user) => ({
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      active: user.active,
      created_at: user.created_at,
      permissions: normalizePermissions(user.permissions_json, user.role),
    }))
    return response.json({ users })
  } catch (error) {
    return sendError(response, 500, error.message)
  }
})

app.post('/api/users', requireAuth, requireUserManager, async (request, response) => {
  const { username, password, role, permissions } = request.body ?? {}
  if (typeof username !== 'string' || typeof password !== 'string' || !['admin', 'clerk', 'judge'].includes(role)) {
    return sendError(response, 400, 'أدخل اسم المستخدم وكلمة المرور والدور الصحيح.')
  }
  try {
    const user = await provisionUser({ username, password, role, permissions })
    await recordAudit(request.user.id, 'user.create', 'user', user.id, { role, username: user.username, permissions: user.permissions })
    return response.status(201).json({ user })
  } catch (error) {
    const status = error.message.includes('UNIQUE') || error.message.includes('Username') || error.message.includes('مستخدم بالفعل') ? 400 : 400
    return sendError(response, status, error.message.includes('مستخدم بالفعل') ? 'اسم المستخدم مستخدم بالفعل.' : error.message)
  }
})

app.patch('/api/users/:id', requireAuth, requireUserManager, async (request, response) => {
  const { role, active, permissions } = request.body ?? {}
  if (role !== undefined && !['admin', 'clerk', 'judge'].includes(role)) return sendError(response, 400, 'الدور غير صالح.')
  if (active !== undefined && typeof active !== 'boolean') return sendError(response, 400, 'حالة الحساب غير صالحة.')
  if (permissions !== undefined && (!permissions || typeof permissions !== 'object' || Array.isArray(permissions))) {
    return sendError(response, 400, 'قائمة الصلاحيات غير صالحة.')
  }

  const existing = await findUserById(request.params.id)
  if (!existing) return sendError(response, 404, 'المستخدم غير موجود.', 'NOT_FOUND')

  const nextRole = role ?? existing.role
  const normalizedPermissions = permissions !== undefined ? normalizePermissions(permissions, nextRole) : undefined

  if (request.params.id === String(request.user.id) && role && role !== 'admin') return sendError(response, 400, 'لا يمكن إزالة صلاحية المدير من حسابك.')
  if (request.params.id === String(request.user.id) && active === false) return sendError(response, 400, 'لا يمكن تعطيل حساب المدير الحالي.')
  if (request.params.id === String(request.user.id) && normalizedPermissions && !normalizedPermissions.manageUsers) {
    return sendError(response, 400, 'لا يمكن إزالة صلاحية إدارة المستخدمين من حسابك الحالي.')
  }
  try {
    await updateUserRecord(request.params.id, { role, active, permissions: normalizedPermissions })
    await recordAudit(request.user.id, 'user.update', 'user', request.params.id, { role, active, permissions: normalizedPermissions })
    return response.json({ ok: true })
  } catch (error) {
    return sendError(response, 400, error.message)
  }
})

app.delete('/api/users/:id', requireAuth, requireUserManager, async (request, response) => {
  if (request.params.id === String(request.user.id)) return sendError(response, 400, 'لا يمكن حذف حساب المدير الحالي.')
  const existing = await findUserById(request.params.id)
  if (!existing) return sendError(response, 404, 'المستخدم غير موجود.', 'NOT_FOUND')
  await deleteUserRecord(request.params.id)
  await recordAudit(request.user.id, 'user.delete', 'user', request.params.id)
  return response.status(204).end()
})

app.get('/api/state', requireAuth, async (_request, response) => {
  try {
    const ws = await getWorkspaceState()
    return response.json(ws)
  } catch (error) {
    return sendError(response, 500, error.message)
  }
})

function validatePermissionsOnStateUpdate(current, next, user) {
  const permissions = normalizePermissions(user.permissions, user.role)
  const fieldsChanged = JSON.stringify(current.customFields) !== JSON.stringify(next.customFields)
    || JSON.stringify(current.visibleColumns) !== JSON.stringify(next.visibleColumns)
  if (fieldsChanged && !permissions.manageFields && !permissions.manageSettings) {
    return 'لا تملك صلاحية تعديل أو إضافة حقول البيانات.'
  }

  const settingKeys = ['savedQueries', 'caseTypes', 'courts', 'departments', 'workflowStages', 'reportOptions', 'defaultPage']
  if (settingKeys.some((key) => JSON.stringify(current[key]) !== JSON.stringify(next[key])) && !permissions.manageSettings) {
    return 'لا تملك صلاحية تعديل إعدادات النظام.'
  }

  const sessionsChanged = JSON.stringify(current.sessions) !== JSON.stringify(next.sessions)
  if (sessionsChanged && !permissions.manageSessions && !permissions.editCase && !permissions.deleteCase) {
    return 'لا تملك صلاحية إدارة الجلسات.'
  }

  if (next.cases.length > current.cases.length && !permissions.createCase) {
    return 'لا تملك صلاحية قيد قضايا جديدة.'
  }
  if (next.cases.length < current.cases.length && !permissions.deleteCase) {
    return 'لا تملك صلاحية حذف القضايا.'
  }

  if (!permissions.editCase && !permissions.createCase && !permissions.deleteCase && !permissions.manageSessions && !permissions.manageFields && !permissions.manageSettings) {
    const actorLabel = ROLE_LABELS[user.role] || 'القاضي'
    return validateJudgeUpdate(current, next, { ...user, actorLabel })
  }

  return null
}

app.put('/api/state', requireAuth, async (request, response) => {
  const { state, expectedVersion } = request.body ?? {}
  if (!Number.isInteger(expectedVersion)) return sendError(response, 400, 'إصدار البيانات مطلوب.')
  const stateError = validateWorkspace(state)
  if (stateError) return sendError(response, 422, stateError)

  const current = await getWorkspaceState()
  const permissionError = validatePermissionsOnStateUpdate(current.state, state, request.user)
  if (permissionError) return sendError(response, 403, permissionError, 'FORBIDDEN')

  try {
    const result = await replaceWorkspaceState(state, expectedVersion, request.user.id)
    const summary = summarizeWorkspaceMutation(current.state, state, request.user.username)
    const syncedNotice = await createSyncedNotification({
      recipientId: null,
      senderId: request.user.id,
      senderName: request.user.username,
      category: 'workspace',
      title: summary.title,
      body: summary.body,
      caseId: summary.caseId,
    }).catch(() => null)
    realtimeHub?.broadcastWorkspaceUpdate({
      version: result.version,
      actorId: request.user.id,
      actorName: request.user.username,
      summary,
    })
    if (syncedNotice) {
      realtimeHub?.broadcastNotification(syncedNotice)
    }
    return response.json(result)
  } catch (error) {
    if (error.code === 'VERSION_CONFLICT') {
      const fresh = await getWorkspaceState()
      return response.status(409).json({ error: 'عُدلت البيانات من جهاز آخر. أعد تحميل آخر نسخة قبل المتابعة.', code: error.code, currentVersion: fresh.version })
    }
    throw error
  }
})

app.delete('/api/cases/:id', requireAuth, async (request, response) => {
  if (!request.user.permissions?.deleteCase) {
    return sendError(response, 403, 'لا تملك صلاحية حذف القضايا.', 'FORBIDDEN')
  }
  try {
    const result = await deleteCaseCascade(request.params.id, request.user.id)
    const summary = {
      title: `حذف القضية · ${result.deletedCaseId}`,
      body: `قام ${request.user.username} بحذف القضية والسجلات المرتبطة بها`,
      caseId: null,
    }
    const syncedNotice = await createSyncedNotification({
      recipientId: null,
      senderId: request.user.id,
      senderName: request.user.username,
      category: 'workspace',
      title: summary.title,
      body: summary.body,
    }).catch(() => null)
    realtimeHub?.broadcastWorkspaceUpdate({
      version: result.version,
      actorId: request.user.id,
      actorName: request.user.username,
      summary,
    })
    if (syncedNotice) {
      realtimeHub?.broadcastNotification(syncedNotice)
    }
    return response.json(result)
  } catch (error) {
    return sendError(response, error.status || 500, error.message, error.code)
  }
})

app.get('/api/chat/users', requireAuth, async (_request, response) => {
  try {
    const onlineSet = new Set(realtimeHub?.getOnlineUserIds() || [])
    const users = await listChatDirectoryUsers()
    return response.json({
      users: users.map((user) => ({
        ...user,
        online: onlineSet.has(String(user.id)),
      })),
    })
  } catch (error) {
    return sendError(response, 500, error.message)
  }
})

app.get('/api/chat/messages', requireAuth, async (request, response) => {
  try {
    const roomType = request.query.roomType === 'private' ? 'private' : 'public'
    const peerId = request.query.peerId ? String(request.query.peerId) : null
    const messages = await listChatMessages({
      userId: request.user.id,
      roomType,
      peerId,
    })
    return response.json({ messages })
  } catch (error) {
    return sendError(response, 500, error.message)
  }
})

app.post('/api/chat/attachments', requireAuth, async (request, response) => {
  try {
    const { fileName, mimeType, dataBase64 } = request.body ?? {}
    if (typeof fileName !== 'string' || typeof dataBase64 !== 'string' || !dataBase64.trim()) {
      return sendError(response, 400, 'بيانات الملف المرفق غير صالحة.')
    }
    const cleanBase64 = dataBase64.replace(/^data:[^;]+;base64,/, '').trim()
    if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
      return sendError(response, 400, 'تنسيق الملف المرفق غير مدعوم.')
    }
    const buffer = Buffer.from(cleanBase64, 'base64')
    if (buffer.length === 0 || buffer.length > MAX_CHAT_ATTACHMENT_BYTES) {
      return sendError(response, 413, 'يجب ألا يتجاوز حجم الملف أو الصورة 5 ميجابايت.')
    }
    const attachment = await saveChatAttachment({
      uploaderId: request.user.id,
      fileName,
      mimeType,
      sizeBytes: buffer.length,
      dataBase64: cleanBase64,
    })
    return response.status(201).json({ attachment })
  } catch (error) {
    return sendError(response, error.status || 500, error.message)
  }
})

app.get('/api/chat/attachments/:id', requireAuth, async (request, response) => {
  try {
    const attachment = await getChatAttachmentForUser(request.params.id, request.user.id)
    if (attachment === null) return sendError(response, 404, 'المرفق غير موجود.', 'NOT_FOUND')
    if (attachment === false) return sendError(response, 403, 'لا تملك صلاحية عرض هذا المرفق.', 'FORBIDDEN')

    const buffer = Buffer.from(attachment.dataBase64, 'base64')
    const safeImage = attachment.isImage && isSafeImageMime(attachment.mimeType)
    const encodedName = encodeURIComponent(attachment.fileName || 'attachment')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Content-Type', safeImage ? attachment.mimeType : 'application/octet-stream')
    response.setHeader(
      'Content-Disposition',
      `${safeImage ? 'inline' : 'attachment'}; filename*=UTF-8''${encodedName}`,
    )
    response.setHeader('Cache-Control', 'private, max-age=3600')
    return response.send(buffer)
  } catch (error) {
    return sendError(response, 500, error.message)
  }
})

app.post('/api/chat/messages', requireAuth, async (request, response) => {
  try {
    const { roomType, recipientId, body, attachmentIds } = request.body ?? {}
    const message = await createChatMessage({
      sender: request.user,
      roomType: roomType === 'private' ? 'private' : 'public',
      recipientId,
      body,
      attachmentIds,
    })
    realtimeHub?.broadcastChatMessage(message)

    const attachmentsCount = message.attachments?.length || 0
    const previewText = message.body
      ? message.body.slice(0, 120)
      : attachmentsCount > 0
        ? (message.attachments.every((a) => a.isImage) ? `أرسل ${attachmentsCount > 1 ? 'صوراً' : 'صورة'}` : `أرسل ملفاً مرفقاً`)
        : ''

    const notification = await createSyncedNotification({
      recipientId: message.roomType === 'private' ? message.recipientId : null,
      senderId: request.user.id,
      senderName: request.user.username,
      category: message.roomType === 'private' ? 'chat_private' : 'chat_public',
      title: message.roomType === 'private'
        ? `رسالة خاصة من ${request.user.username}`
        : `دردشة عامة · ${request.user.username}`,
      body: previewText,
      chatRoomType: message.roomType,
      chatPeerId: message.roomType === 'private' ? request.user.id : null,
    }).catch(() => null)

    if (notification) {
      realtimeHub?.broadcastNotification(notification)
    }

    return response.status(201).json({ message })
  } catch (error) {
    return sendError(response, error.status || 500, error.message)
  }
})

app.get('/api/notifications', requireAuth, async (request, response) => {
  try {
    const notifications = await listSyncedNotificationsForUser(request.user.id)
    return response.json({ notifications })
  } catch (error) {
    return sendError(response, 500, error.message)
  }
})

app.post('/api/notifications/:id/read', requireAuth, async (request, response) => {
  try {
    const ok = await markSyncedNotificationRead(request.params.id, request.user.id)
    if (!ok) return sendError(response, 404, 'التنبيه غير موجود.', 'NOT_FOUND')
    realtimeHub?.sendToUser(request.user.id, {
      type: 'notification:read',
      notificationId: request.params.id,
    })
    return response.json({ ok: true })
  } catch (error) {
    return sendError(response, 500, error.message)
  }
})

app.post('/api/notifications/read-all', requireAuth, async (request, response) => {
  try {
    const readIds = await markAllSyncedNotificationsRead(request.user.id)
    realtimeHub?.sendToUser(request.user.id, {
      type: 'notification:read-all',
      readIds,
    })
    return response.json({ ok: true, readIds })
  } catch (error) {
    return sendError(response, 500, error.message)
  }
})

const isProduction = process.env.NODE_ENV === 'production'

if (isProduction && existsSync(resolve(distDir, 'index.html'))) {
  app.use(express.static(distDir, { index: false, maxAge: '1h' }))
  app.use((request, response, next) => {
    if (request.originalUrl.startsWith('/api/')) return next()
    response.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate')
    return response.sendFile(resolve(distDir, 'index.html'))
  })
} else {
  const { createServer: createViteServer } = await import('vite')
  const { readFileSync } = await import('node:fs')
  const vite = await createViteServer({
    server: {
      middlewareMode: true,
      hmr: false,
      allowedHosts: true,
    },
    appType: 'custom',
  })
  app.use(vite.middlewares)
  app.use(async (request, response, next) => {
    if (request.originalUrl.startsWith('/api/')) return next()
    try {
      let template = readFileSync(resolve(rootDir, 'index.html'), 'utf-8')
      template = await vite.transformIndexHtml(request.originalUrl, template)
      response.status(200).set({
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      }).end(template)
    } catch (error) {
      vite.ssrFixStacktrace(error)
      next(error)
    }
  })
}

app.use((error, _request, response, _next) => {
  if (response.headersSent) return
  const status = error.status || (error.type === 'entity.too.large' ? 413 : 500)
  if (status >= 500) console.error(error)
  return sendError(response, status, status >= 500 ? 'حدث خطأ داخلي.' : error.message)
})

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`Court API listening on http://0.0.0.0:${port}`)
})
realtimeHub = createRealtimeHub(server)

function shutdown() {
  realtimeHub?.close()
  server.close(async () => {
    await closePool().catch(() => {})
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)