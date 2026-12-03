import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { isTransientPgError, withDbRetry } from './dbRetry.js'

describe('dbRetry', () => {
  it('detects PostgreSQL admin termination and transient connection errors', () => {
    const adminTerminated = Object.assign(
      new Error('terminating connection due to administrator command'),
      { code: '57P01' },
    )
    assert.equal(isTransientPgError(adminTerminated), true)
    assert.equal(isTransientPgError({ code: 'ECONNRESET', message: 'read ECONNRESET' }), true)
    assert.equal(isTransientPgError({ message: 'Connection terminated unexpectedly' }), true)
    assert.equal(isTransientPgError({ code: '23505', message: 'duplicate key value' }), false)
    assert.equal(isTransientPgError(null), false)
  })

  it('retries transient failures and succeeds once connection recovers', async () => {
    let attempts = 0
    const result = await withDbRetry(async () => {
      attempts += 1
      if (attempts < 3) {
        throw Object.assign(new Error('terminating connection due to administrator command'), { code: '57P01' })
      }
      return 'ok'
    }, { retries: 2, delayMs: 1 })

    assert.equal(result, 'ok')
    assert.equal(attempts, 3)
  })

  it('does not retry non-transient errors such as constraint or version conflicts', async () => {
    let attempts = 0
    await assert.rejects(
      () => withDbRetry(async () => {
        attempts += 1
        const err = new Error('conflict')
        err.code = 'VERSION_CONFLICT'
        throw err
      }, { retries: 2, delayMs: 1 }),
      (err) => err.code === 'VERSION_CONFLICT',
    )
    assert.equal(attempts, 1)
  })
})
