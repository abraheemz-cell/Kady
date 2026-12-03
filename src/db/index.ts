import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import { isTransientPgError } from '../utils/dbRetry.js'
import * as schema from './schema.ts'

const { Pool } = pg

declare global {
  // eslint-disable-next-line no-var
  var _postgresPool: pg.Pool | undefined
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      idleTimeoutMillis: 10000,
      allowExitOnIdle: true,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      connectionTimeoutMillis: 15000,
    })

    global._postgresPool.on('error', (err) => {
      if (isTransientPgError(err)) return
      console.error('Unexpected SQL pool error:', err?.message || err)
    })
  }
  return global._postgresPool
}

const pool = createPool()
export const db = drizzle(pool, { schema })

export async function closePool() {
  if (global._postgresPool) {
    await global._postgresPool.end()
    global._postgresPool = undefined
  }
}
