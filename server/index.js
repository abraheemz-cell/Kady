import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import cors from 'cors'
import express from 'express'
import rateLimit from 'express-rate-limit'
import helmet from 'helmet'
import { authenticate, hashToken, provisionUser } from './auth.js'
import { db, deleteSession, deleteUserRecord, expireOldSessions, findSession, findUserById, getWorkspaceState, hasUsers, listUsers, recordAudit, replaceWorkspaceState, updateUserRecord } from './db.js'

const rootDir = resolve(fileURLToPath(new URL('..', import.meta.url)))
const distDir = resolve(rootDir, 'dist')
const port = Number(process.env.PORT || 3001)
const app = express()
const allowedOrigins = new Set((process.env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173,capacitor://localhost,https://localhost').split(',').map((origin) => origin.trim()).filter(Boolean))
const stateKeys = ['cases', 'sessions', 'customFields', 'visibleColumns', 'savedQueries', 'caseTypes', 'courts', 'departments', 'workflowStages', 'reportOptions']
const editableCaseKeys = new Set(['status', 'history', 'fileHolder', 'fileMovements'])

app.disable('x-powered-by')
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }))
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true)
    return callback(null, false)
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type'],
}))
app.use(express.json({ limit: '8mb' }))

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'محاولات دخول كثيرة. حاول بعد قليل.' },
})

function sendError(response, status, message, code) {
  response.status(status).json({ error: message, ...(code ? { code } : {}) })
}

function requireAuth(request, response, next) {
  expireOldSessions()
  const authorization = request.get('authorization') || ''
  const match = authorization.match(/^Bearer\s+([A-Za-z0-9_-]{32,})$/)
  if (!match) return sendError(response, 401, 'يلزم تسجيل الدخول', 'AUTH_REQUIRED')
  const user = findSession(hashToken(match[1]))
  if (!user) return sendError(response, 401, 'انتهت الجلسة. سجّل الدخول مجدداً.', 'SESSION_EXPIRED')
  request.user = user
  request.sessionHash = hashToken(match[1])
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

app.get('/api/auth/bootstrap', (_request, response) => {
  return response.json({ setupRequired: !hasUsers() })
})

app.post('/api/auth/bootstrap', loginLimiter, (request, response) => {
  if (hasUsers()) return sendError(response, 409, 'تم إعداد حساب المدير بالفعل.', 'SETUP_COMPLETE')

  const { username, password } = request.body ?? {}
  if (typeof username !== 'string' || typeof password !== 'string') {
    return sendError(response, 400, 'أدخل اسم المستخدم وكلمة المرور.')
  }

  try {
    const user = provisionUser({ username, password, role: 'admin' })
    recordAudit(user.id, 'auth.bootstrap', 'user', user.id, { role: 'admin' })
    const result = authenticate(username, password)
    return response.json({ ...result, ...getWorkspaceState() })
  } catch (error) {
    return sendError(response, 400, error.message)
  }
})

app.post('/api/auth/login', loginLimiter, (request, response) => {
  const { username, password } = request.body ?? {}
  if (typeof username !== 'string' || typeof password !== 'string' || username.length > 64 || password.length > 256) {
    return sendError(response, 400, 'أدخل اسم المستخدم وكلمة المرور.')
  }

  const result = authenticate(username, password)
  if (!result) return sendError(response, 401, 'بيانات الدخول غير صحيحة.')
  recordAudit(result.user.id, 'auth.login', 'session', null, { role: result.user.role })
  return response.json({ ...result, ...getWorkspaceState() })
})

app.get('/api/auth/me', requireAuth, (request, response) => response.json({ user: request.user }))

app.post('/api/auth/logout', requireAuth, (request, response) => {
  deleteSession(request.sessionHash)
  recordAudit(request.user.id, 'auth.logout', 'session')
  return response.status(204).end()
})

function requireAdmin(request, response, next) {
  if (request.user.role !== 'admin') return sendError(response, 403, 'إدارة المستخدمين متاحة للمدير فقط.', 'FORBIDDEN')
  return next()
}

app.get('/api/users', requireAuth, requireAdmin, (_request, response) => {
  return response.json({ users: listUsers() })
})

app.post('/api/users', requireAuth, requireAdmin, (request, response) => {
  const { username, password, role } = request.body ?? {}
  if (typeof username !== 'string' || typeof password !== 'string' || !['admin', 'clerk', 'judge'].includes(role)) {
    return sendError(response, 400, 'أدخل اسم المستخدم وكلمة المرور والدور الصحيح.')
  }
  try {
    const user = provisionUser({ username, password, role })
    recordAudit(request.user.id, 'user.create', 'user', user.id, { role, username: user.username })
    return response.status(201).json({ user })
  } catch (error) {
    const status = error.message.includes('UNIQUE') || error.message.includes('Username') ? 400 : 400
    return sendError(response, status, error.message.includes('UNIQUE') ? 'اسم المستخدم مستخدم بالفعل.' : error.message)
  }
})

app.patch('/api/users/:id', requireAuth, requireAdmin, (request, response) => {
  const { role, active } = request.body ?? {}
  if (role !== undefined && !['admin', 'clerk', 'judge'].includes(role)) return sendError(response, 400, 'الدور غير صالح.')
  if (active !== undefined && typeof active !== 'boolean') return sendError(response, 400, 'حالة الحساب غير صالحة.')
  if (request.params.id === request.user.id && role && role !== 'admin') return sendError(response, 400, 'لا يمكن إزالة صلاحية المدير من حسابك.')
  if (request.params.id === request.user.id && active === false) return sendError(response, 400, 'لا يمكن تعطيل حساب المدير الحالي.')
  try {
    if (!findUserById(request.params.id)) return sendError(response, 404, 'المستخدم غير موجود.', 'NOT_FOUND')
    updateUserRecord(request.params.id, { role, active })
    recordAudit(request.user.id, 'user.update', 'user', request.params.id, { role, active })
    return response.json({ ok: true })
  } catch (error) {
    return sendError(response, 400, error.message)
  }
})

app.delete('/api/users/:id', requireAuth, requireAdmin, (request, response) => {
  if (request.params.id === request.user.id) return sendError(response, 400, 'لا يمكن حذف حساب المدير الحالي.')
  if (!findUserById(request.params.id)) return sendError(response, 404, 'المستخدم غير موجود.', 'NOT_FOUND')
  deleteUserRecord(request.params.id)
  recordAudit(request.user.id, 'user.delete', 'user', request.params.id)
  return response.status(204).end()
})

app.get('/api/state', requireAuth, (_request, response) => response.json(getWorkspaceState()))

app.put('/api/state', requireAuth, (request, response) => {
  const { state, expectedVersion } = request.body ?? {}
  if (!Number.isInteger(expectedVersion)) return sendError(response, 400, 'إصدار البيانات مطلوب.')
  const stateError = validateWorkspace(state)
  if (stateError) return sendError(response, 422, stateError)

  const current = getWorkspaceState()
  if (request.user.role === 'judge') {
    const permissionError = validateJudgeUpdate(current.state, state, request.user)
    if (permissionError) return sendError(response, 403, permissionError, 'FORBIDDEN')
  }

  try {
    return response.json(replaceWorkspaceState(state, expectedVersion, request.user.id))
  } catch (error) {
    if (error.code === 'VERSION_CONFLICT') {
      return response.status(409).json({ error: 'عُدلت البيانات من جهاز آخر. أعد تحميل آخر نسخة قبل المتابعة.', code: error.code, currentVersion: getWorkspaceState().version })
    }
    throw error
  }
})

if (existsSync(resolve(distDir, 'index.html'))) {
  app.use(express.static(distDir, { index: false, maxAge: '1h' }))
  app.get('/{*path}', (request, response, next) => {
    if (request.path.startsWith('/api/')) return next()
    return response.sendFile(resolve(distDir, 'index.html'))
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

function shutdown() {
  server.close(() => {
    db.close()
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)