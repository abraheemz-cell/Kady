import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import { createUserRecord, findUserById, findUserByUsername } from './cloudSqlDb.js'
import { normalizePermissions } from '../src/utils/permissions.js'

const SESSION_TTL_MS = 24 * 60 * 60 * 1000
const PASSWORD_LENGTH = 64
const memorySessions = new Map()

export function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  return {
    salt,
    hash: scryptSync(password, salt, PASSWORD_LENGTH).toString('hex'),
  }
}

export function verifyPassword(password, salt, storedHash) {
  if (!salt || !storedHash) return false
  const candidate = Buffer.from(hashPassword(password, salt).hash, 'hex')
  const expected = Buffer.from(storedHash, 'hex')
  return candidate.length === expected.length && timingSafeEqual(candidate, expected)
}

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

export function createSession(tokenHash, userId, expiresAt) {
  memorySessions.set(tokenHash, { userId: String(userId), expiresAt })
}

export async function findSession(tokenHash) {
  const session = memorySessions.get(tokenHash)
  if (!session) return null
  if (Date.now() > session.expiresAt) {
    memorySessions.delete(tokenHash)
    return null
  }
  const user = await findUserById(session.userId)
  if (!user || !user.active) return null
  return {
    id: String(user.id),
    uid: user.uid,
    username: user.username,
    role: user.role,
    permissions_json: user.permissionsJson,
  }
}

export function deleteSession(tokenHash) {
  memorySessions.delete(tokenHash)
}

export function expireOldSessions() {
  const now = Date.now()
  for (const [hash, session] of memorySessions.entries()) {
    if (session.expiresAt <= now) memorySessions.delete(hash)
  }
}

export async function authenticate(username, password) {
  const normalizedUsername = username.trim().toLowerCase()
  const user = await findUserByUsername(normalizedUsername)
  if (!user || !user.active || !verifyPassword(password, user.passwordSalt, user.passwordHash)) return null

  const permissions = normalizePermissions(user.permissionsJson, user.role)
  const token = randomBytes(32).toString('base64url')
  const expiresAt = Date.now() + SESSION_TTL_MS
  createSession(hashToken(token), user.id, expiresAt)
  return {
    token,
    expiresAt: new Date(expiresAt).toISOString(),
    user: { id: String(user.id), uid: user.uid, username: user.username, role: user.role, permissions },
  }
}

export async function provisionUser({ username, password, role, permissions }) {
  if (!['admin', 'clerk', 'judge'].includes(role)) throw new Error('Role must be admin, clerk, or judge')
  const normalizedUsername = username.trim().toLowerCase()
  if (!/^[\p{L}\p{N}._-]{3,48}$/u.test(normalizedUsername)) throw new Error('اسم المستخدم يجب أن يكون من 3 إلى 48 حرفًا أو رقمًا')
  const existing = await findUserByUsername(normalizedUsername)
  if (existing) throw new Error('اسم المستخدم مستخدم بالفعل.')
  if (typeof password !== 'string' || password.length < 4 || password.length > 256) throw new Error('يجب أن تتكون كلمة المرور من 4 أحرف على الأقل وبحد أقصى 256 حرفًا')
  const normalizedPermissions = normalizePermissions(permissions, role)
  const passwordData = hashPassword(password)
  const uid = randomUUID()
  const user = await createUserRecord({
    uid,
    username: normalizedUsername,
    passwordSalt: passwordData.salt,
    passwordHash: passwordData.hash,
    role,
    permissions: normalizedPermissions,
  })
  return { id: String(user.id), uid: user.uid, username: user.username, role: user.role, permissions: normalizedPermissions }
}