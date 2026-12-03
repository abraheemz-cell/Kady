export function getTodayIso(now = new Date()) {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function parseLocalDate(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') return null
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day, 12, 0, 0)
  if (Number.isNaN(date.getTime())) return null
  return date
}

export function shiftDateIso(isoDate, deltaDays) {
  const base = parseLocalDate(isoDate) || new Date()
  const shifted = new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays, 12, 0, 0)
  return getTodayIso(shifted)
}

export function getWeekStartIso(isoDate) {
  const base = parseLocalDate(isoDate) || new Date()
  const dayOfWeek = base.getDay() // 0 = Sunday ... 6 = Saturday
  const start = new Date(base.getFullYear(), base.getMonth(), base.getDate() - dayOfWeek, 12, 0, 0)
  return getTodayIso(start)
}

const ARABIC_WEEKDAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']

export function getWeekDays(anchorIso) {
  const startIso = getWeekStartIso(anchorIso)
  return Array.from({ length: 7 }, (_, index) => {
    const iso = shiftDateIso(startIso, index)
    const parsed = parseLocalDate(iso)
    return {
      iso,
      weekday: ARABIC_WEEKDAYS[parsed.getDay()],
      dayNumber: parsed.getDate(),
      month: parsed.getMonth() + 1,
      year: parsed.getFullYear(),
    }
  })
}

export function formatNumber(value) {
  const numeric = Number(value)
  if (Number.isNaN(numeric)) return '0'
  return new Intl.NumberFormat('ar-YE-u-nu-latn').format(numeric)
}

export function formatDate(value) {
  const parsed = parseLocalDate(value)
  if (!parsed) return 'غير محدد'
  return new Intl.DateTimeFormat('ar-YE-u-nu-latn', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    calendar: 'gregory',
  }).format(parsed)
}

export function formatDateTime(value) {
  if (!value) return 'غير مسجل'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return 'غير مسجل'
  return new Intl.DateTimeFormat('ar-YE-u-nu-latn', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    calendar: 'gregory',
  }).format(parsed)
}

export function formatLongArabicDate(now = new Date()) {
  return new Intl.DateTimeFormat('ar-YE-u-nu-latn', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    calendar: 'gregory',
  }).format(now)
}

export function formatMonthYear(isoDate) {
  const parsed = parseLocalDate(isoDate) || new Date()
  return {
    month: new Intl.DateTimeFormat('ar-YE-u-nu-latn', { month: 'long', calendar: 'gregory' }).format(parsed),
    year: String(parsed.getFullYear()),
  }
}

export function formatShortWeekRange(weekDays) {
  if (!Array.isArray(weekDays) || weekDays.length === 0) return ''
  const first = parseLocalDate(weekDays[0].iso)
  const last = parseLocalDate(weekDays[weekDays.length - 1].iso)
  const firstStr = new Intl.DateTimeFormat('ar-YE-u-nu-latn', { day: 'numeric', month: 'short', calendar: 'gregory' }).format(first)
  const lastStr = new Intl.DateTimeFormat('ar-YE-u-nu-latn', { day: 'numeric', month: 'short', calendar: 'gregory' }).format(last)
  return `${firstStr} – ${lastStr}`
}

export function getLastMonths(count = 6, now = new Date()) {
  return Array.from({ length: count }, (_, offset) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (count - 1 - offset), 1, 12, 0, 0)
    const yearMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    const label = new Intl.DateTimeFormat('ar-YE-u-nu-latn', { month: 'short', calendar: 'gregory' }).format(date)
    return { yearMonth, label }
  })
}

export const HIJRI_MONTHS = [
  'محرم',
  'صفر',
  'ربيع الأول',
  'ربيع الآخر',
  'جمادى الأولى',
  'جمادى الآخرة',
  'رجب',
  'شعبان',
  'رمضان',
  'شوال',
  'ذو القعدة',
  'ذو الحجة',
]

function resolveLocalCalendarDate(value) {
  if (!value) return null
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null
    return new Date(value.getFullYear(), value.getMonth(), value.getDate(), 12, 0, 0)
  }
  const parsedIso = parseLocalDate(String(value))
  if (parsedIso) return parsedIso
  const fallback = new Date(value)
  if (Number.isNaN(fallback.getTime())) return null
  return new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate(), 12, 0, 0)
}

export function getHijriParts(value) {
  const date = resolveLocalCalendarDate(value)
  if (!date) return null
  const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
  }).formatToParts(date)
  const year = Number.parseInt(parts.find((part) => part.type === 'year')?.value || '', 10)
  const month = Number.parseInt(parts.find((part) => part.type === 'month')?.value || '', 10)
  const day = Number.parseInt(parts.find((part) => part.type === 'day')?.value || '', 10)
  if (!year || !month || !day) return null
  return { year, month, day }
}

function compareHijriTuples(a, b) {
  if (a.year !== b.year) return a.year - b.year
  if (a.month !== b.month) return a.month - b.month
  return a.day - b.day
}

export function hijriToGregorianIso(hijriYear, hijriMonth, hijriDay) {
  const year = Math.min(1500, Math.max(1300, Number.parseInt(hijriYear, 10) || 1448))
  const month = Math.min(12, Math.max(1, Number.parseInt(hijriMonth, 10) || 1))
  const requestedDay = Math.min(30, Math.max(1, Number.parseInt(hijriDay, 10) || 1))

  const epochUtc = Date.UTC(622, 6, 19)
  const approxDaysFromEpoch = Math.round(((year - 1) * 354.367) + ((month - 1) * 29.53) + (requestedDay - 1))
  let candidate = new Date(epochUtc + (approxDaysFromEpoch * 86400000))
  candidate = new Date(candidate.getUTCFullYear(), candidate.getUTCMonth(), candidate.getUTCDate(), 12, 0, 0)

  const target = { year, month, day: requestedDay }
  for (let step = 0; step < 30; step += 1) {
    const current = getHijriParts(candidate)
    if (!current) break
    const diff = compareHijriTuples(target, current)
    if (diff === 0) return getTodayIso(candidate)

    const approxDayDelta = ((target.year - current.year) * 354) + ((target.month - current.month) * 29) + (target.day - current.day)
    const jump = approxDayDelta === 0 ? (diff > 0 ? 1 : -1) : Math.max(-35, Math.min(35, approxDayDelta))
    candidate = new Date(candidate.getFullYear(), candidate.getMonth(), candidate.getDate() + jump, 12, 0, 0)

    const afterJump = getHijriParts(candidate)
    if (requestedDay === 30 && afterJump && (afterJump.year > year || (afterJump.year === year && afterJump.month > month))) {
      const prevDay = new Date(candidate.getFullYear(), candidate.getMonth(), candidate.getDate() - 1, 12, 0, 0)
      const prevParts = getHijriParts(prevDay)
      if (prevParts && prevParts.year === year && prevParts.month === month && prevParts.day === 29) {
        return getTodayIso(prevDay)
      }
    }
  }

  return getTodayIso(candidate)
}

export function getHijriDaysInMonth(hijriYear, hijriMonth) {
  const iso = hijriToGregorianIso(hijriYear, hijriMonth, 30)
  const parts = getHijriParts(iso)
  return parts?.day === 30 ? 30 : 29
}

export function formatHijriDate(value) {
  const date = resolveLocalCalendarDate(value)
  if (!date) return 'غير محدد'
  return new Intl.DateTimeFormat('ar-YE-u-ca-islamic-umalqura-nu-latn', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

