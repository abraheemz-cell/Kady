import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import { createSession, createUserRecord, findUserByUsername } from './db.js'

const SESSION_TTL_MS = 8 * 60 * 60 * 1000
const PASSWORD_LENGTH = 64

export function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  return {
    salt,
    hash: scryptSync(password, salt, PASSWORD_LENGTH).toString('hex'),
  }
}

export function verifyPassword(password, salt, storedHash) {
  const candidate = Buffer.from(hashPassword(password, salt).hash, 'hex')
  const expected = Buffer.from(storedHash, 'hex')
  return candidate.length === expected.length && timingSafeEqual(candidate, expected)
}

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

export function authenticate(username, password) {
  const normalizedUsername = username.trim().toLowerCase()
  const user = findUserByUsername(normalizedUsername)
  if (!user || !user.active || !verifyPassword(password, user.password_salt, user.password_hash)) return null

  const token = randomBytes(32).toString('base64url')
  const expiresAt = Date.now() + SESSION_TTL_MS
  createSession(hashToken(token), user.id, expiresAt)
  return {
    token,
    expiresAt: new Date(expiresAt).toISOString(),
    user: { id: user.id, username: user.username, role: user.role },
  }
}

export function provisionUser({ username, password, role }) {
  if (!['admin', 'clerk', 'judge'].includes(role)) throw new Error('Role must be admin, clerk, or judge')
  const normalizedUsername = username.trim().toLowerCase()
  if (!/^[\p{L}\p{N}._-]{3,48}$/u.test(normalizedUsername)) throw new Error('اسم المستخدم يجب أن يكون من 3 إلى 48 حرفًا أو رقمًا')
  if (findUserByUsername(normalizedUsername)) throw new Error('اسم المستخدم مستخدم بالفعل.')
  if (typeof password !== 'string' || password.length < 4 || password.length > 256) throw new Error('يجب أن تتكون كلمة المرور من 4 أحرف على الأقل وبحد أقصى 256 حرفًا')
  const passwordData = hashPassword(password)
  const user = { id: randomUUID(), username: normalizedUsername, role, ...passwordData }
  createUserRecord({
    id: user.id,
    username: user.username,
    passwordSalt: user.salt,
    passwordHash: user.hash,
    role: user.role,
  })
  return { id: user.id, username: user.username, role: user.role }
}