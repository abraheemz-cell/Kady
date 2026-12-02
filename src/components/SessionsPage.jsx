import { useState } from 'react'
import { CalendarDays, Check, ChevronLeft, ChevronRight, Pencil, Plus, Trash2, UsersRound, X } from 'lucide-react'
import { scopeByCourt } from '../utils/caseLogic.js'
import {
  formatDate,
  formatMonthYear,
  formatNumber,
  formatShortWeekRange,
  getTodayIso,
  getWeekDays,
  shiftDateIso,
} from '../utils/dateUtils.js'

const SESSION_STATUSES = ['قادمة', 'منعقدة', 'مؤجلة', 'ملغاة']

export function SessionsPage({
  sessions,
  activeCourt,
  onSelect,
  onSchedule,
  onEditSession,
  onUpdateSessionStatus,
  onDeleteSession,
  canManageSessions,
}) {
  const todayIso = getTodayIso()
  const [anchorDate, setAnchorDate] = useState(todayIso)
  const [selectedDay, setSelectedDay] = useState('')
  const [showAllSessions, setShowAllSessions] = useState(true)
  const [confirmDeleteId, setConfirmDeleteId] = useState('')

  const scopedSessions = scopeByCourt(sessions, activeCourt)
  const weekDays = getWeekDays(anchorDate)
  const weekStart = weekDays[0].iso
  const weekEnd = weekDays[6].iso
  const { month, year } = formatMonthYear(anchorDate)
  const weekRangeLabel = formatShortWeekRange(weekDays)

  const sessionCountByDate = new Map()
  for (const s of scopedSessions) {
    sessionCountByDate.set(s.date, (sessionCountByDate.get(s.date) || 0) + 1)
  }

  const displayedSessions = [...scopedSessions]
    .filter((session) => {
      if (selectedDay) return session.date === selectedDay
      if (!showAllSessions) return session.date >= weekStart && session.date <= weekEnd
      return true
    })
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))

  return (
    <>
      <section className="calendar-strip" aria-label="التقويم القضائي الأسبوعي">
        <div className="calendar-month">
          <span className="section-kicker">التقويم القضائي</span>
          <strong>{month} <span className="tabular-nums">{year}</span></strong>
          <button
            type="button"
            className="text-button calendar-today-btn"
            onClick={() => { setAnchorDate(todayIso); setSelectedDay('') }}
          >
            العودة لليوم
          </button>
        </div>

        <button
          type="button"
          className="calendar-arrow"
          aria-label="الأسبوع السابق"
          title="الأسبوع السابق"
          onClick={() => { setAnchorDate((d) => shiftDateIso(d, -7)); setSelectedDay('') }}
        >
          <ChevronRight size={17} />
        </button>

        <div className="calendar-days-row">
          {weekDays.map((day) => {
            const count = sessionCountByDate.get(day.iso) || 0
            const isSelected = selectedDay === day.iso
            const isToday = day.iso === todayIso
            return (
              <button
                type="button"
                key={day.iso}
                className={`calendar-day ${isSelected ? 'selected-day' : ''} ${isToday ? 'today-day' : ''}`}
                aria-pressed={isSelected}
                onClick={() => {
                  setSelectedDay((prev) => (prev === day.iso ? '' : day.iso))
                  setShowAllSessions(false)
                }}
              >
                <span>{day.weekday}</span>
                <strong className="tabular-nums">{formatNumber(day.dayNumber)}</strong>
                <i className={count > 0 ? 'has-session' : ''} title={count > 0 ? `${count} جلسات` : undefined} />
              </button>
            )
          })}
        </div>

        <button
          type="button"
          className="calendar-arrow"
          aria-label="الأسبوع التالي"
          title="الأسبوع التالي"
          onClick={() => { setAnchorDate((d) => shiftDateIso(d, 7)); setSelectedDay('') }}
        >
          <ChevronLeft size={17} />
        </button>
      </section>

      <section className="panel sessions-panel">
        <div className="panel-heading">
          <div>
            <span className="section-kicker">مواعيد المحكمة</span>
            <h2>
              {selectedDay
                ? `جلسات يوم ${formatDate(selectedDay)}`
                : showAllSessions
                  ? 'كل الجلسات المجدولة'
                  : <>الأسبوع المحدد <span className="muted-inline">· {weekRangeLabel}</span></>}
            </h2>
          </div>
          <div className="sessions-heading-tools">
            <div className="segmented-toggle" role="group" aria-label="نطاق العرض">
              <button
                type="button"
                className={!selectedDay && showAllSessions ? 'active' : ''}
                onClick={() => { setSelectedDay(''); setShowAllSessions(true) }}
              >
                الكل
              </button>
              <button
                type="button"
                className={!selectedDay && !showAllSessions ? 'active' : ''}
                onClick={() => { setSelectedDay(''); setShowAllSessions(false) }}
              >
                هذا الأسبوع
              </button>
            </div>
            <span className="session-total tabular-nums">
              <CalendarDays size={15} />
              {formatNumber(displayedSessions.length)} جلسات
            </span>
          </div>
        </div>

        <div className="session-list">
          {displayedSessions.map((session) => {
            const statusClass = session.status === 'منعقدة'
              ? 'status-complete'
              : session.status === 'مؤجلة'
                ? 'status-postponed'
                : session.status === 'ملغاة'
                  ? 'status-cancelled'
                  : 'status-active'

            return (
              <div className="session-row-card" key={session.id}>
                <button type="button" className="session-row-main" onClick={() => onSelect(session.caseId)}>
                  <div className="session-time tabular-nums">
                    <strong>{session.time}</strong>
                    <span>{formatDate(session.date)}</span>
                  </div>
                  <div className="session-line"><i /></div>
                  <div className="session-main">
                    <div className="session-main-top">
                      <strong>{session.subject}</strong>
                      <span className={`status-badge ${statusClass}`}>{session.status}</span>
                    </div>
                    <span>{session.caseId} · {session.court}</span>
                    <small><UsersRound size={13} />{session.room}</small>
                  </div>
                </button>

                {canManageSessions && (
                  <div className="session-row-actions">
                    <select
                      className="session-status-select"
                      aria-label={`حالة جلسة ${session.caseId}`}
                      value={session.status || 'قادمة'}
                      onChange={(event) => onUpdateSessionStatus(session.id, event.target.value)}
                    >
                      {SESSION_STATUSES.map((status) => (
                        <option key={status} value={status}>{status}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="icon-button"
                      title="تعديل موعد الجلسة"
                      aria-label={`تعديل موعد جلسة ${session.caseId}`}
                      onClick={() => onEditSession(session)}
                    >
                      <Pencil size={14} />
                    </button>
                    {confirmDeleteId === session.id ? (
                      <div className="inline-confirm">
                        <button
                          type="button"
                          className="icon-button confirm-danger"
                          aria-label="تأكيد حذف الجلسة"
                          onClick={() => { onDeleteSession(session.id); setConfirmDeleteId('') }}
                        >
                          <Check size={14} />
                        </button>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label="إلغاء الحذف"
                          onClick={() => setConfirmDeleteId('')}
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="icon-button danger-ghost"
                        title="حذف الجلسة"
                        aria-label={`حذف جلسة ${session.caseId}`}
                        onClick={() => setConfirmDeleteId(session.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}

          {displayedSessions.length === 0 && (
            <div className="empty-state">
              <CalendarDays size={28} />
              <strong>{selectedDay ? `لا توجد جلسات في ${formatDate(selectedDay)}` : 'لا توجد جلسات مجدولة'}</strong>
              <span>أضف موعداً جديداً لبدء تنظيم الأجندة أو اعرض كل الجلسات.</span>
              <div className="empty-actions">
                {selectedDay && (
                  <button type="button" className="button-plain" onClick={() => { setSelectedDay(''); setShowAllSessions(true) }}>
                    عرض كل الجلسات
                  </button>
                )}
                {canManageSessions && (
                  <button type="button" className="button-secondary" onClick={onSchedule}>
                    <Plus size={15} />جدولة جلسة
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  )
}
