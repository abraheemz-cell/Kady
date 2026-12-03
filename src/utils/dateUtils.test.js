import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  HIJRI_MONTHS,
  formatDate,
  formatHijriDate,
  formatNumber,
  getHijriDaysInMonth,
  getHijriParts,
  getLastMonths,
  getTodayIso,
  getWeekDays,
  getWeekStartIso,
  hijriToGregorianIso,
  shiftDateIso,
} from './dateUtils.js'

describe('dateUtils', () => {
  it('formats ISO date and shifts days accurately without timezone drift', () => {
    const fixed = new Date(2026, 11, 2, 12, 0, 0) // Dec 2, 2026
    assert.equal(getTodayIso(fixed), '2026-12-02')
    assert.equal(shiftDateIso('2026-12-02', 7), '2026-12-09')
    assert.equal(shiftDateIso('2026-12-02', -3), '2026-11-29')
  })

  it('builds a 7-day Sunday-Saturday week for any anchor date', () => {
    // 2026-12-02 is a Wednesday (day 3) -> week starts Sunday 2026-11-29
    assert.equal(getWeekStartIso('2026-12-02'), '2026-11-29')
    const days = getWeekDays('2026-12-02')
    assert.equal(days.length, 7)
    assert.equal(days[0].iso, '2026-11-29')
    assert.equal(days[0].weekday, 'الأحد')
    assert.equal(days[3].iso, '2026-12-02')
    assert.equal(days[6].iso, '2026-12-05')
  })

  it('returns 6 consecutive months ending with the reference month', () => {
    const months = getLastMonths(6, new Date(2026, 11, 2, 12, 0, 0))
    assert.equal(months.length, 6)
    assert.deepEqual(
      months.map((m) => m.yearMonth),
      ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'],
    )
  })

  it('formats numbers cleanly using Western Latin digits to avoid broken glyph fallbacks', () => {
    assert.equal(formatNumber(0), '0')
    assert.equal(formatNumber(143), '143')
    assert.equal(formatDate(''), 'غير محدد')
    assert.equal(formatHijriDate(''), 'غير محدد')
  })

  it('converts between Gregorian ISO dates and Hijri Umm al-Qura dates accurately', () => {
    assert.equal(HIJRI_MONTHS.length, 12)
    const parts = getHijriParts('2026-12-03')
    assert.deepEqual(parts, { year: 1448, month: 6, day: 23 })
    assert.equal(formatHijriDate('2026-12-03'), '23 جمادى الآخرة 1448 هـ')

    const roundTrip = hijriToGregorianIso(parts.year, parts.month, parts.day)
    assert.equal(roundTrip, '2026-12-03')

    const anotherIso = hijriToGregorianIso(1447, 9, 1) // 1 Ramadan 1447
    assert.deepEqual(getHijriParts(anotherIso), { year: 1447, month: 9, day: 1 })

    const daysInMonth = getHijriDaysInMonth(1448, 6)
    assert.ok(daysInMonth === 29 || daysInMonth === 30)
  })
})
