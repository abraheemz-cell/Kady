import {
  ArrowLeft,
  BriefcaseBusiness,
  CalendarDays,
  ChevronLeft,
  Clock3,
  FileArchive,
  FileText,
  Gavel,
  Plus,
  Sparkles,
} from 'lucide-react'
import { computeChartData, computeDashboardMetrics } from '../utils/caseLogic.js'
import { formatDate, formatNumber, parseLocalDate } from '../utils/dateUtils.js'

export function Dashboard({
  cases,
  sessions,
  activeCourt,
  onNavigate,
  onSelect,
  canCreateCase,
  canManageSessions,
  canViewReports,
  canLoadSampleData,
  onNewCase,
  onScheduleSession,
  onLoadSampleData,
}) {
  const metrics = computeDashboardMetrics(cases, sessions, activeCourt)
  const chart = computeChartData(cases, sessions, activeCourt)

  const stats = [
    { label: 'إجمالي القضايا النشطة', value: formatNumber(metrics.active), change: `${formatNumber(metrics.totalCases)} قضية في السجل`, icon: BriefcaseBusiness, tone: 'green' },
    { label: 'جلسات اليوم', value: formatNumber(metrics.todaySessions), change: `${formatNumber(metrics.totalSessions)} جلسة في الأجندة`, icon: CalendarDays, tone: 'blue' },
    { label: 'محجوزة للحكم', value: formatNumber(metrics.waiting), change: 'قيد المداولة والفصل', icon: Gavel, tone: 'amber' },
    { label: 'ملفات مكتملة', value: formatNumber(metrics.completed), change: 'مفصولة ومؤرشفة', icon: FileArchive, tone: 'slate' },
  ]

  return (
    <>
      {cases.length === 0 && (canCreateCase || canLoadSampleData) && (
        <section className="welcome-banner" aria-label="البدء السريع">
          <div>
            <strong>ابدأ العمل في سجل المحكمة</strong>
            <p>السجل فارغ حالياً. يمكنك قيد أول قضية مباشرة أو تحميل بيانات تجريبية جاهزة لاستعراض القضايا والجلسات والتقارير.</p>
          </div>
          <div className="welcome-banner-actions">
            {canLoadSampleData && (
              <button type="button" className="button-secondary" onClick={onLoadSampleData}>
                <Sparkles size={15} />تحميل بيانات تجريبية
              </button>
            )}
            {canCreateCase && (
              <button type="button" className="button-primary" onClick={onNewCase}>
                <Plus size={15} />قيد قضية جديدة
              </button>
            )}
          </div>
        </section>
      )}

      <section className="stats-grid" aria-label="ملخص القضايا">
        {stats.map(({ label, value, change, icon: Icon, tone }) => (
          <article className={`stat-block stat-${tone}`} key={label}>
            <div className="stat-top">
              <span>{label}</span>
              <span className="stat-icon"><Icon size={18} /></span>
            </div>
            <div className="stat-value tabular-nums">{value}</div>
            <div className="stat-foot">{change}</div>
          </article>
        ))}
      </section>

      <section className="overview-grid">
        <article className="panel workload-panel">
          <div className="panel-heading">
            <div>
              <span className="section-kicker">نظرة تحليلية</span>
              <h2>حركة القضايا والجلسات</h2>
            </div>
            {canViewReports && (
              <button type="button" className="text-button" onClick={() => onNavigate('reports')}>
                التقارير <ArrowLeft size={15} />
              </button>
            )}
          </div>

          <div className="chart-summary">
            <strong className="tabular-nums">{formatNumber(chart.total)}</strong>
            <span>سجل وجلسة خلال آخر 6 أشهر</span>
          </div>

          <div className="chart-area" role="img" aria-label="رسم بياني لحركة القضايا والجلسات خلال الأشهر الستة الماضية">
            <div className="chart-y-labels tabular-nums">
              {chart.yLabels.map((tick) => (
                <span key={tick}>{formatNumber(tick)}</span>
              ))}
            </div>
            <div className="chart-plot">
              <div className="chart-grid-lines"><i /><i /><i /><i /><i /></div>
              <div className="bar-set">
                {chart.bars.map((bar) => (
                  <div className="bar-group" key={bar.yearMonth} title={`${bar.label}: ${bar.cases} قضايا، ${bar.sessions} جلسات`}>
                    <div className="bars">
                      <span
                        className="bar-cases"
                        style={{ height: `${bar.cases ? Math.max((bar.cases / chart.chartMax) * 100, 6) : 0}%` }}
                        aria-label={`${bar.cases} قضايا`}
                      />
                      <span
                        className="bar-sessions"
                        style={{ height: `${bar.sessions ? Math.max((bar.sessions / chart.chartMax) * 100, 6) : 0}%` }}
                        aria-label={`${bar.sessions} جلسات`}
                      />
                    </div>
                    <small>{bar.label}</small>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="chart-legend">
            <span><i className="legend-current" />القضايا المسجلة</span>
            <span><i className="legend-previous" />الجلسات المجدولة</span>
            <span className="chart-period">آخر 6 أشهر</span>
          </div>
        </article>

        <article className="panel hearings-panel">
          <div className="panel-heading">
            <div>
              <span className="section-kicker">الأجندة القادمة</span>
              <h2>الجلسات المقبلة</h2>
            </div>
            <button
              type="button"
              className="icon-button subtle-button"
              onClick={() => onNavigate('sessions')}
              aria-label="عرض كل الجلسات"
            >
              <ArrowLeft size={17} />
            </button>
          </div>

          {metrics.upcomingSessions.length === 0 ? (
            <div className="empty-state compact-empty">
              <CalendarDays size={26} />
              <strong>لا توجد جلسات قادمة</strong>
              <span>أضف موعد جلسة لمتابعة الأجندة اليومية.</span>
              {canManageSessions && cases.length > 0 && (
                <button type="button" className="button-secondary" onClick={onScheduleSession}>
                  <Plus size={14} />جدولة جلسة
                </button>
              )}
            </div>
          ) : (
            <div className="hearing-list">
              {metrics.upcomingSessions.slice(0, 4).map((session, index) => {
                const parsed = parseLocalDate(session.date)
                const dayNum = parsed ? parsed.getDate() : '—'
                const monthShort = parsed
                  ? new Intl.DateTimeFormat('ar-YE-u-nu-latn', { month: 'short', calendar: 'gregory' }).format(parsed)
                  : ''
                return (
                  <button className="hearing-row" type="button" key={session.id} onClick={() => onSelect(session.caseId)}>
                    <div className="hearing-date tabular-nums">
                      <strong>{dayNum}</strong>
                      <span>{monthShort}</span>
                    </div>
                    <div className="hearing-info">
                      <strong>{session.subject}</strong>
                      <span>{session.room}</span>
                      <small className="tabular-nums"><Clock3 size={12} />{session.time}</small>
                    </div>
                    <span className={`hearing-index index-${index + 1} tabular-nums`}>
                      {String(index + 1).padStart(2, '0')}
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          <button type="button" className="full-link" onClick={() => onNavigate('sessions')}>
            فتح جدول الجلسات <ArrowLeft size={15} />
          </button>
        </article>
      </section>

      <section className="panel latest-panel">
        <div className="panel-heading latest-heading">
          <div>
            <span className="section-kicker">آخر التحديثات</span>
            <h2>القضايا التي تحتاج متابعة</h2>
          </div>
          <button type="button" className="text-button" onClick={() => onNavigate('cases')}>
            كل القضايا <ArrowLeft size={15} />
          </button>
        </div>

        <div className="latest-list">
          {metrics.needsAttention.map((item) => (
            <button type="button" className="latest-row" key={item.id} onClick={() => onSelect(item.id)}>
              <span className="case-type-mark"><FileText size={17} /></span>
              <span className="latest-case">
                <strong>{item.subject}</strong>
                <small>{item.id} · {item.court}</small>
              </span>
              <span className={`status-badge ${item.status === 'للحكم' ? 'status-judgment' : 'status-postponed'}`}>
                {item.status}
              </span>
              <span className="latest-date tabular-nums">{formatDate(item.session)}</span>
              <ChevronLeft size={16} className="latest-arrow" />
            </button>
          ))}
          {metrics.needsAttention.length === 0 && (
            <p className="empty-inline">لا توجد قضايا محجوزة للحكم أو مؤجلة تتطلب متابعة عاجلة.</p>
          )}
        </div>
      </section>
    </>
  )
}
