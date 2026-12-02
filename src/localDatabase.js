import { Capacitor } from '@capacitor/core'
import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite'

const databaseName = 'court_cases'
const storageTable = 'app_storage'
let database
let nativeStorageEnabled = false
let writeQueue = Promise.resolve()
let writeError = null
const values = new Map()

export async function initializeLocalDatabase() {
  if (!Capacitor.isNativePlatform()) return

  const sqlite = new SQLiteConnection(CapacitorSQLite)
  const secret = await sqlite.isSecretStored()
  if (!secret.result) {
    const randomBytes = new Uint8Array(32)
    if (typeof globalThis.crypto?.getRandomValues === 'function') {
      globalThis.crypto.getRandomValues(randomBytes)
    } else {
      for (let index = 0; index < randomBytes.length; index += 1) randomBytes[index] = Math.floor(Math.random() * 256)
    }
    const passphrase = [...randomBytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
    await sqlite.setEncryptionSecret(passphrase)
  }
  const consistency = await sqlite.checkConnectionsConsistency()
  if (!consistency.result) await sqlite.closeAllConnections()

  const existing = await sqlite.isConnection(databaseName, false)
  database = existing.result
    ? await sqlite.retrieveConnection(databaseName, false)
    : await sqlite.createConnection(databaseName, true, 'encryption', 1, false)
  await database.open()
  await database.execute(`CREATE TABLE IF NOT EXISTS ${storageTable} (key TEXT PRIMARY KEY, value TEXT NOT NULL)`)

  const result = await database.query(`SELECT key, value FROM ${storageTable}`)
  for (const row of result.values ?? []) values.set(row.key, row.value)

  const legacyKeys = Object.keys(window.localStorage).filter((key) => key.startsWith('qadaa-'))
  for (const key of legacyKeys) {
    if (values.has(key)) continue
    const value = window.localStorage.getItem(key)
    if (value === null) continue
    values.set(key, value)
    await database.run(
      `INSERT INTO ${storageTable} (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [key, value],
    )
  }

  for (const key of legacyKeys) window.localStorage.removeItem(key)
  nativeStorageEnabled = true
}

export function getLocalValue(key) {
  return nativeStorageEnabled ? values.get(key) ?? null : window.localStorage.getItem(key)
}

export function setLocalValue(key, value) {
  if (!nativeStorageEnabled) {
    window.localStorage.setItem(key, value)
    return
  }

  values.set(key, value)
  queueWrite(() => database.run(
    `INSERT INTO ${storageTable} (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, value],
  ), 'Local database write failed')
}

export function removeLocalValue(key) {
  if (!nativeStorageEnabled) {
    window.localStorage.removeItem(key)
    return
  }

  values.delete(key)
  queueWrite(() => database.run(`DELETE FROM ${storageTable} WHERE key = ?`, [key]), 'Local database delete failed')
}

export async function flushLocalDatabase() {
  await writeQueue
  if (writeError) {
    const error = writeError
    writeError = null
    throw error
  }
}

function queueWrite(operation, message) {
  writeQueue = writeQueue.then(operation).catch((error) => {
    writeError = error
    console.error(message, error)
  })
}