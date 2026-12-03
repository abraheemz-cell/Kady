const TRANSIENT_PG_CODES = new Set([
  '57P01', // admin_shutdown / terminating connection due to administrator command
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now (Cloud SQL waking up)
  '08000', // connection_exception
  '08001', // sqlclient_unable_to_establish_sqlconnection
  '08003', // connection_does_not_exist
  '08006', // connection_failure
  'ECONNRESET',
  'ECONNREFUSED',
  'EPIPE',
  'ETIMEDOUT',
])

export function isTransientPgError(error) {
  if (!error) return false
  const code = String(error.code || error.cause?.code || '').toUpperCase()
  if (TRANSIENT_PG_CODES.has(code)) return true

  const message = String(error.message || error.cause?.message || '').toLowerCase()
  return (
    message.includes('terminating connection due to administrator command') ||
    message.includes('connection terminated unexpectedly') ||
    message.includes('server closed the connection unexpectedly') ||
    message.includes('client has encountered a connection error') ||
    message.includes('cannot connect now') ||
    message.includes('econnreset')
  )
}

export async function withDbRetry(operation, { retries = 2, delayMs = 200 } = {}) {
  let attempt = 0
  while (true) {
    try {
      return await operation()
    } catch (error) {
      if (attempt >= retries || !isTransientPgError(error) || error?.code === 'VERSION_CONFLICT') {
        throw error
      }
      attempt += 1
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt))
    }
  }
}
