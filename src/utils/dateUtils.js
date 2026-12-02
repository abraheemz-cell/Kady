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
