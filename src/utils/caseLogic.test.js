import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  STANDARD_CASE_FIELDS,
  addCustomFieldToState,
  applyCaseSaveToWorkspace,
  buildCasesCsv,
  computeChartData,
  computeDashboardMetrics,
  computeReportMetrics,
  createSampleWorkspaceData,
  deleteCaseFromWorkspace,
  filterAndSortCases,
  generateNextCaseId,
  getCaseAlerts,
  getCaseFieldValue,
  paginateItems,
  removeCustomFieldFromState,
  renameCustomFieldInState,
} from './caseLogic.js'
import { pruneDeletedCaseAlertIds } from './notifications.js'

describe('caseLogic', () => {
  const fixedNow = new Date(2026, 11, 2, 10, 0, 0) // 2026-12-02

  it('generates collision-free sequential case IDs even after deletions', () => {
    const existing = [
      { id: 'ق م 143/2026' },
      { id: 'ق م 148/2026' },
    ]
    assert.equal(generateNextCaseId(existing, fixedNow), 'ق م 149/2026')
    assert.equal(generateNextCaseId([], fixedNow), 'ق م 143/2026')
  })

  it('filters and sorts cases by search term, customData, status, and court', () => {
    const { cases } = createSampleWorkspaceData(fixedNow)
    const westOnly = filterAndSortCases(cases, { activeCourt: 'محكمة غرب الأمانة' })
    assert.equal(westOnly.length, 2)

    const bySearch = filterAndSortCases(cases, { search: 'الحداد' })
    assert.equal(bySearch.length, 1)
    assert.equal(bySearch[0].id, 'ق م 145/2026')

    const byStatus = filterAndSortCases(cases, { statusFilter: 'للحكم' })
    assert.equal(byStatus.length, 1)
    assert.equal(byStatus[0].status, 'للحكم')
  })

  it('paginates lists accurately and clamps out-of-range page numbers', () => {
    const items = Array.from({ length: 23 }, (_, i) => ({ id: i + 1 }))
    const page1 = paginateItems(items, 1, 10)
    assert.equal(page1.items.length, 10)
    assert.equal(page1.totalPages, 3)
    assert.equal(page1.startIndex, 1)
    assert.equal(page1.endIndex, 10)

    const page3 = paginateItems(items, 99, 10)
    assert.equal(page3.currentPage, 3)
    assert.equal(page3.items.length, 3)
    assert.equal(page3.startIndex, 21)
    assert.equal(page3.endIndex, 23)
  })

  it('computes accurate dashboard metrics and dynamic chart axis across all sessions', () => {
    const { cases, sessions } = createSampleWorkspaceData(fixedNow)
    const metrics = computeDashboardMetrics(cases, sessions, 'جميع المحاكم', fixedNow)
    assert.equal(metrics.totalCases, 4)
    assert.equal(metrics.active, 3)
    assert.equal(metrics.waiting, 1)
    assert.equal(metrics.completed, 1)
    assert.equal(metrics.todaySessions, 1)
    assert.equal(metrics.upcomingSessions.length, 3)

    const chart = computeChartData(cases, sessions, 'جميع المحاكم', fixedNow)
    assert.equal(chart.bars.length, 6)
    assert.equal(chart.yLabels.length, 5)
    assert.equal(chart.yLabels[0], chart.chartMax)
    assert.equal(chart.yLabels[4], 0)
    assert.ok(chart.total >= 4)
  })

  it('computes exact court-filtered report metrics and average sessions without cross-court mismatch', () => {
    const { cases, sessions } = createSampleWorkspaceData(fixedNow)
    const westReports = computeReportMetrics(cases, sessions, 'محكمة غرب الأمانة')
    assert.equal(westReports.reportCases.length, 2)
    assert.equal(westReports.reportSessions.length, 2)
    assert.equal(westReports.avgSessions, 1)

    const southReports = computeReportMetrics(cases, sessions, 'محكمة جنوب الأمانة')
    assert.equal(southReports.reportCases.length, 1)
    assert.equal(southReports.reportSessions.length, 1)
    assert.equal(southReports.avgSessions, 1)
  })

  it('generates alerts for today sessions and judgment-pending cases and builds escaped CSV', () => {
    const { cases, sessions } = createSampleWorkspaceData(fixedNow)
    const alerts = getCaseAlerts(cases, sessions, 'جميع المحاكم', fixedNow)
    assert.ok(alerts.some((a) => a.type === 'session'))
    assert.ok(alerts.some((a) => a.type === 'judgment'))

    const csv = buildCasesCsv(cases)
    assert.ok(csv.startsWith('\uFEFF'))
    assert.ok(csv.includes('مطالبة بمستحقات'))
  })

  it('adds, renames, and removes custom fields cleanly while propagating values across cases and columns', () => {
    const added = addCustomFieldToState(['رقم الوارد'], ['رقم القضية', 'الموضوع'], 'ملاحظات القيد')
    assert.equal(added.ok, true)
    assert.deepEqual(added.customFields, ['رقم الوارد', 'ملاحظات القيد'])
    assert.ok(added.visibleColumns.includes('ملاحظات القيد'))

    const rejectedStandard = addCustomFieldToState([], [], 'الموضوع')
    assert.equal(rejectedStandard.ok, false)

    const sampleCases = [{ id: 'ق م 143/2026', customData: { 'رقم الوارد': '2026/99' } }]
    const renamed = renameCustomFieldInState(
      { customFields: ['رقم الوارد'], visibleColumns: ['رقم القضية', 'رقم الوارد'], cases: sampleCases },
      'رقم الوارد',
      'رقم السجل',
    )
    assert.equal(renamed.ok, true)
    assert.deepEqual(renamed.customFields, ['رقم السجل'])
    assert.deepEqual(renamed.visibleColumns, ['رقم القضية', 'رقم السجل'])
    assert.equal(renamed.cases[0].customData['رقم السجل'], '2026/99')
    assert.equal(Object.hasOwn(renamed.cases[0].customData, 'رقم الوارد'), false)

    const removed = removeCustomFieldFromState(
      { customFields: renamed.customFields, visibleColumns: renamed.visibleColumns, cases: renamed.cases },
      'رقم السجل',
    )
    assert.deepEqual(removed.customFields, [])
    assert.equal(removed.cases[0].customData['رقم السجل'], undefined)
  })

  it('saves all case fields, prevents duplicate IDs, and cascades ID/subject renames to sessions', () => {
    const { cases, sessions } = createSampleWorkspaceData(fixedNow)
    const created = applyCaseSaveToWorkspace({
      cases,
      sessions,
      values: {
        id: 'ق م 500/2026',
        subject: 'نزاع عقد مقاولات',
        type: 'تجاري',
        court: 'محكمة غرب الأمانة',
        plaintiff: 'أحمد',
        defendant: 'خالد',
        room: 'الدائرة التجارية الأولى',
        level: 'استئناف',
        priority: 'عاجل',
        status: 'مؤجلة',
        registeredAt: '2026-12-01',
        session: '2026-12-10',
        customData: { 'رقم الوارد': '77/أ' },
      },
      now: fixedNow,
    })
    assert.equal(created.ok, true)
    assert.equal(created.cases[0].id, 'ق م 500/2026')
    assert.equal(created.cases[0].level, 'استئناف')
    assert.equal(created.cases[0].status, 'مؤجلة')
    assert.equal(getCaseFieldValue(created.cases[0], 'رقم الوارد'), '77/أ')
    assert.equal(STANDARD_CASE_FIELDS.length, 14)

    const duplicate = applyCaseSaveToWorkspace({
      cases: created.cases,
      sessions: created.sessions,
      values: { id: 'ق م 500/2026', subject: 'مكرر' },
      existingId: cases[0].id,
      now: fixedNow,
    })
    assert.equal(duplicate.ok, false)

    const updated = applyCaseSaveToWorkspace({
      cases: created.cases,
      sessions: created.sessions,
      values: {
        ...cases[0],
        id: 'ق م 901/2026',
        subject: 'موضوع معدل بالكامل',
        level: 'عليا',
      },
      existingId: cases[0].id,
      now: fixedNow,
    })
    assert.equal(updated.ok, true)
    assert.equal(updated.caseId, 'ق م 901/2026')
    const linkedSession = updated.sessions.find((s) => s.id === 'جلسة-sample-2')
    assert.equal(linkedSession.caseId, 'ق م 901/2026')
    assert.equal(linkedSession.subject, 'موضوع معدل بالكامل')
  })

  it('deletes a case along with all linked sessions and related alert IDs without affecting other cases', () => {
    const cases = [
      { id: 'ق م 201/2026', subject: 'قضية أولى', status: 'للحكم' },
      { id: 'ق م 202/2026', subject: 'قضية ثانية', status: 'منظورة' },
    ]
    const sessions = [
      { id: 's-1', caseId: 'ق م 201/2026', date: '2026-12-05', time: '09:00' },
      { id: 's-2', caseId: 'ق م 201/2026', date: '2026-12-08', time: '10:30' },
      { id: 's-3', caseId: 'ق م 202/2026', date: '2026-12-06', time: '11:00' },
    ]
    const result = deleteCaseFromWorkspace({ cases, sessions, caseId: 'ق م 201/2026' })
    assert.equal(result.ok, true)
    assert.deepEqual(result.cases.map((c) => c.id), ['ق م 202/2026'])
    assert.deepEqual(result.sessions.map((s) => s.id), ['s-3'])
    assert.deepEqual(result.removedSessionIds, ['s-1', 's-2'])

    const alertIds = [
      'judgment-ق م 201/2026',
      'urgent-ق م 201/2026-للحكم',
      'session-today-s-1-2026-12-05',
      'session-upcoming-s-2-2026-12-08',
      'session-upcoming-s-3-2026-12-06',
      'judgment-ق م 202/2026',
    ]
    const remainingAlerts = pruneDeletedCaseAlertIds(alertIds, 'ق م 201/2026', result.removedSessionIds)
    assert.deepEqual(remainingAlerts, [
      'session-upcoming-s-3-2026-12-06',
      'judgment-ق م 202/2026',
    ])
  })
})
