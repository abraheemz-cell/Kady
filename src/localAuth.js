import { flushLocalDatabase, getLocalValue, removeLocalValue, setLocalValue } from './localDatabase.js'
import { normalizePermissions } from './utils/permissions.js'

const usersKey = 'qadaa-local-users'
const localSessionKey = 'qadaa-local-session'
let activeUserId = getLocalValue(localSessionKey) || null

function setActiveSession(userId) {
  activeUserId = userId || null
  if (activeUserId) {
    setLocalValue(localSessionKey, activeUserId)
  } else {
    removeLocalValue(localSessionKey)
  }
}

function readUsers() {
  try {
    const value = JSON.parse(getLocalValue(usersKey) || '[]')
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

function saveUsers(users) {
  setLocalValue(usersKey, JSON.stringify(users))
}

function validateCredentials(username, password) {
  const normalizedUsername = username.trim().toLowerCase()
  if (!/^[\p{L}\p{N}._-]{3,48}$/u.test(normalizedUsername)) {
    throw new Error('اسم المستخدم يجب أن يكون من 3 إلى 48 حرفًا أو رقمًا')
  }
  if (typeof password !== 'string' || password.length < 4 || password.length > 256) {
    throw new Error('يجب أن تتكون كلمة المرور من 4 أحرف على الأقل وبحد أقصى 256 حرفًا')
  }
  return normalizedUsername
}

function toHex(bytes) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function createRandomUUID() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()

  const bytes = getRandomBytes(16)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = toHex(bytes)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function fromHex(value) {
  return new Uint8Array(value.match(/.{2}/g).map((part) => Number.parseInt(part, 16)))
}

function getRandomBytes(length) {
  const bytes = new Uint8Array(length)
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256)
    }
  }
  return bytes
}

const sha256Constants = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]

function rotateRight(value, count) {
  return (value >>> count) | (value << (32 - count))
}

function sha256(input) {
  const paddingLength = (input.length + 9 + 63) & ~63
  const padded = new Uint8Array(paddingLength)
  padded.set(input)
  padded[input.length] = 0x80
  const bitLength = input.length * 8
  for (let index = 0; index < 8; index += 1) {
    padded[padded.length - 1 - index] = (bitLength / (2 ** (8 * index))) & 0xff
  }

  let hash0 = 0x6a09e667
  let hash1 = 0xbb67ae85
  let hash2 = 0x3c6ef372
  let hash3 = 0xa54ff53a
  let hash4 = 0x510e527f
  let hash5 = 0x9b05688c
  let hash6 = 0x1f83d9ab
  let hash7 = 0x5be0cd19

  const words = new Uint32Array(64)
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let index = 0; index < 16; index += 1) {
      const position = offset + index * 4
      words[index] = (padded[position] << 24) | (padded[position + 1] << 16) | (padded[position + 2] << 8) | padded[position + 3]
    }
    for (let index = 16; index < 64; index += 1) {
      const sigma0 = rotateRight(words[index - 15], 7) ^ rotateRight(words[index - 15], 18) ^ (words[index - 15] >>> 3)
      const sigma1 = rotateRight(words[index - 2], 17) ^ rotateRight(words[index - 2], 19) ^ (words[index - 2] >>> 10)
      words[index] = (words[index - 16] + sigma0 + words[index - 7] + sigma1) >>> 0
    }

    let a = hash0
    let b = hash1
    let c = hash2
    let d = hash3
    let e = hash4
    let f = hash5
    let g = hash6
    let h = hash7

    for (let index = 0; index < 64; index += 1) {
      const upper1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25)
      const choice = (e & f) ^ (~e & g)
      const temporary1 = (h + upper1 + choice + sha256Constants[index] + words[index]) >>> 0
      const upper0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22)
      const majority = (a & b) ^ (a & c) ^ (b & c)
      const temporary2 = (upper0 + majority) >>> 0
      h = g
      g = f
      f = e
      e = (d + temporary1) >>> 0
      d = c
      c = b
      b = a
      a = (temporary1 + temporary2) >>> 0
    }

    hash0 = (hash0 + a) >>> 0
    hash1 = (hash1 + b) >>> 0
    hash2 = (hash2 + c) >>> 0
    hash3 = (hash3 + d) >>> 0
    hash4 = (hash4 + e) >>> 0
    hash5 = (hash5 + f) >>> 0
    hash6 = (hash6 + g) >>> 0
    hash7 = (hash7 + h) >>> 0
  }

  const result = new Uint8Array(32)
  ;[hash0, hash1, hash2, hash3, hash4, hash5, hash6, hash7].forEach((hash, index) => {
    result[index * 4] = (hash >>> 24) & 0xff
    result[index * 4 + 1] = (hash >>> 16) & 0xff
    result[index * 4 + 2] = (hash >>> 8) & 0xff
    result[index * 4 + 3] = hash & 0xff
  })
  return result
}

function hmacSha256(key, data) {
  const blockSize = 64
  const normalizedKey = key.length > blockSize ? sha256(key) : new Uint8Array(key)
  const paddedKey = new Uint8Array(blockSize)
  paddedKey.set(normalizedKey)

  const inner = new Uint8Array(blockSize + data.length)
  const outer = new Uint8Array(blockSize + 32)
  for (let index = 0; index < blockSize; index += 1) {
    inner[index] = paddedKey[index] ^ 0x36
    outer[index] = paddedKey[index] ^ 0x5c
  }
  inner.set(data, blockSize)
  const innerHash = sha256(inner)
  const hmacInput = new Uint8Array(blockSize + innerHash.length)
  hmacInput.set(outer)
  hmacInput.set(innerHash, blockSize)
  return sha256(hmacInput)
}

function pbkdf2Sha256(password, salt, iterations, length) {
  const passwordBytes = new TextEncoder().encode(password)
  const result = new Uint8Array(length)
  const blockCount = Math.ceil(length / 32)

  for (let blockIndex = 1; blockIndex <= blockCount; blockIndex += 1) {
    const input = new Uint8Array(salt.length + 4)
    input.set(salt)
    input.set([((blockIndex >>> 24) & 0xff), ((blockIndex >>> 16) & 0xff), ((blockIndex >>> 8) & 0xff), (blockIndex & 0xff)], salt.length)

    let derived = hmacSha256(passwordBytes, input)
    const accumulated = new Uint8Array(derived)
    for (let iteration = 1; iteration < iterations; iteration += 1) {
      derived = hmacSha256(passwordBytes, derived)
      for (let index = 0; index < 32; index += 1) accumulated[index] ^= derived[index]
    }

    const outputOffset = (blockIndex - 1) * 32
    result.set(accumulated.subarray(0, Math.min(32, length - outputOffset)), outputOffset)
  }
  return result
}

async function hashPassword(password, salt) {
  const subtle = globalThis.crypto?.subtle
  if (subtle?.importKey && subtle?.deriveBits) {
    const key = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
    const bits = await subtle.deriveBits({ name: 'PBKDF2', salt: fromHex(salt), iterations: 210000, hash: 'SHA-256' }, key, 256)
    return toHex(new Uint8Array(bits))
  }
  return toHex(pbkdf2Sha256(password, fromHex(salt), 210000, 32))
}

async function createUserRecord(username, password, role, permissions) {
  if (!['admin', 'clerk', 'judge'].includes(role)) throw new Error('الدور غير صالح.')
  const normalizedUsername = validateCredentials(username, password)
  const users = readUsers()
  if (users.some((user) => user.username === normalizedUsername)) throw new Error('اسم المستخدم مستخدم بالفعل.')

  const normalizedPermissions = normalizePermissions(permissions, role)
  const salt = toHex(getRandomBytes(16))
  const user = {
    id: createRandomUUID(),
    username: normalizedUsername,
    passwordSalt: salt,
    passwordHash: await hashPassword(password, salt),
    role,
    permissions: normalizedPermissions,
    active: true,
    created_at: new Date().toISOString(),
  }
  saveUsers([...users, user])
  await flushLocalDatabase()
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    permissions: normalizedPermissions,
    active: user.active,
    created_at: user.created_at,
  }
}

export async function getLocalBootstrapStatus() {
  return { setupRequired: readUsers().length === 0 }
}

export async function createLocalFirstAdmin(username, password) {
  if (readUsers().length > 0) throw new Error('تم إعداد حساب المدير بالفعل.')
  const user = await createUserRecord(username, password, 'admin')
  setActiveSession(user.id)
  await flushLocalDatabase()
  return { user }
}

export async function loginLocal(username, password) {
  const normalizedUsername = username.trim().toLowerCase()
  const user = readUsers().find((item) => item.username === normalizedUsername && item.active)
  if (!user || await hashPassword(password, user.passwordSalt) !== user.passwordHash) {
    throw new Error('بيانات الدخول غير صحيحة.')
  }
  setActiveSession(user.id)
  await flushLocalDatabase()
  return {
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
      permissions: normalizePermissions(user.permissions, user.role),
    },
  }
}

export async function restoreLocalSession() {
  const savedId = getLocalValue(localSessionKey)
  if (!savedId) return null
  const user = readUsers().find((item) => item.id === savedId && item.active)
  if (!user) {
    setActiveSession(null)
    return null
  }
  setActiveSession(user.id)
  return {
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
      permissions: normalizePermissions(user.permissions, user.role),
    },
  }
}

export function listLocalUsers() {
  return {
    users: readUsers().map(({ id, username, role, permissions, active, created_at }) => ({
      id,
      username,
      role,
      permissions: normalizePermissions(permissions, role),
      active,
      created_at,
    })),
  }
}

export async function createLocalUser(username, password, role, permissions) {
  return { user: await createUserRecord(username, password, role, permissions) }
}

export async function updateLocalUser(id, changes) {
  const users = readUsers()
  const user = users.find((item) => item.id === id)
  if (!user) throw new Error('المستخدم غير موجود.')
  const nextRole = changes.role ?? user.role
  const nextPermissions = changes.permissions !== undefined
    ? normalizePermissions(changes.permissions, nextRole)
    : (changes.role && changes.role !== user.role ? normalizePermissions(null, nextRole) : normalizePermissions(user.permissions, nextRole))

  if (id === activeUserId && changes.role && changes.role !== 'admin') throw new Error('لا يمكن إزالة صلاحية المدير من حسابك.')
  if (id === activeUserId && changes.active === false) throw new Error('لا يمكن تعطيل حسابك الحالي.')
  if (id === activeUserId && !nextPermissions.manageUsers) {
    throw new Error('لا يمكن إزالة صلاحية إدارة المستخدمين من حسابك الحالي.')
  }

  const updatedUsers = users.map((item) => (
    item.id === id
      ? { ...item, ...changes, role: nextRole, permissions: nextPermissions }
      : item
  ))
  if (!updatedUsers.some((item) => item.role === 'admin' && item.active)) throw new Error('يجب إبقاء حساب مدير نشط واحد على الأقل.')
  saveUsers(updatedUsers)
  await flushLocalDatabase()
}

export async function deleteLocalUser(id) {
  if (id === activeUserId) throw new Error('لا يمكن حذف حسابك الحالي.')
  const users = readUsers()
  const user = users.find((item) => item.id === id)
  if (!user) throw new Error('المستخدم غير موجود.')
  const remaining = users.filter((item) => item.id !== id)
  if (!remaining.some((item) => item.role === 'admin' && item.active)) throw new Error('يجب إبقاء حساب مدير نشط واحد على الأقل.')
  saveUsers(remaining)
  await flushLocalDatabase()
}

export function logoutLocal() {
  setActiveSession(null)
}