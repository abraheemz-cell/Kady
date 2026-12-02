import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  PERMISSION_KEYS,
  canAccessControlPanel,
  countEnabledPermissions,
  getAvailableControlPanelTabs,
  getRoleDefaultPermissions,
  normalizePermissions,
} from './permissions.js'

describe('permissions', () => {
  it('provides complete defaults for admin, clerk, and judge roles', () => {
    const admin = getRoleDefaultPermissions('admin')
    assert.equal(countEnabledPermissions(admin), PERMISSION_KEYS.length)
    assert.equal(canAccessControlPanel(admin), true)

    const clerk = getRoleDefaultPermissions('clerk')
    assert.equal(clerk.createCase, true)
    assert.equal(clerk.editCase, true)
    assert.equal(clerk.deleteCase, false)
    assert.equal(clerk.manageFields, false)
    assert.equal(canAccessControlPanel(clerk), false)

    const judge = getRoleDefaultPermissions('judge')
    assert.equal(judge.createCase, false)
    assert.equal(judge.moveFiles, true)
    assert.equal(judge.changeWorkflow, true)
  })

  it('merges custom JSON or object permission overrides cleanly over role defaults', () => {
    const customClerk = normalizePermissions(
      JSON.stringify({ manageFields: true, deleteCase: true, unknownKey: true }),
      'clerk',
    )
    assert.equal(customClerk.manageFields, true)
    assert.equal(customClerk.deleteCase, true)
    assert.equal(customClerk.manageUsers, false)
    assert.equal(canAccessControlPanel(customClerk), true)
    assert.deepEqual(getAvailableControlPanelTabs(customClerk), ['الحقول والبيانات'])

    const customJudge = normalizePermissions({ viewReports: false, manageUsers: true }, 'judge')
    assert.equal(customJudge.viewReports, false)
    assert.equal(customJudge.manageUsers, true)
    assert.deepEqual(getAvailableControlPanelTabs(customJudge), ['المستخدمون والصلاحيات'])
  })
})
