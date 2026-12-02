import { Activity, ArrowDownToLine, ChevronDown, FileArchive, FileText } from 'lucide-react'
import { computeReportMetrics } from '../utils/caseLogic.js'
import { formatDateTime, formatNumber } from '../utils/dateUtils.js'

export function ReportsPage({ cases, sessions, courts, reportOptions, workflowStages, reportFilter, setReportFilter, onExport }) {
  const metrics = computeReportMetrics(cases, sessions, reportFilter, workflowStages)
  const courtChoices = [...new Set([...courts, ...cases.map((item) => item.court).filter(Boolean)])]

  function getRowsForReport(name) {
    if (name.includes('جلس') || name.includes('دائر')) return metrics.byRoom
    if (name.includes('نوع')) return metrics.categories
    if (name.includes('ملف') || name.includes('تنقل')) return metrics.byHolder
    return metrics.byStage
  }

  return (
    <>
      <section className="report-toolbar">
        <div>
          <span className="section-kicker">تقارير المحكمة</span>
          <strong>ملخص الأداء للفترة الحالية</strong>
        </div>
        <div className="report-actions">
          <label className="select-tool">
            <select value={reportFilter} onChange={(event) => setReportFilter(event.target.value)} aria-label="تصفية المحكمة">
              <option value="كل المحاكم">كل المحاكم</option>
              {courtChoices.map((court) => <option key={court} value={court}>{court}</option>)}
            </select>
            <ChevronDown size={13} />
          </label>
          <button type="button" className="button-secondary" onClick={onExport}>
            <ArrowDownToLine size={16} />تصدير CSV
          </button>
        </div>
      </section>

      <section className="report-metrics">
        <div>
          <span>القضايا المسجلة</span>
          <strong className="tabular-nums">{formatNumber(metrics.reportCases.length)}</strong>
          <small>ضمن الفلتر الحالي</small>
        </div>
        <div>
          <span>الجلسات المجدولة</span>
          <strong className="tabular-nums">{formatNumber(metrics.reportSessions.length)}</strong>
          <small>ضمن الأجندة الحالية</small>
        </div>
        <div>
          <span>القضايا المكتملة</span>
          <strong className="tabular-nums">{formatNumber(metrics.completedCount)}</strong>
          <small>مغلقة في السجل</small>
        </div>
        <div>
          <span>متوسط الجلسات</span>
          <strong className="tabular-nums">{formatNumber(metrics.avgSessions)}</strong>
          <small>لكل قضية معروضة</small>
        </div>
      </section>

      <section className="reports-grid">
        {reportOptions.map((reportName, reportIndex) => {
          const movementReport = reportName.includes('ملف') || reportName.includes('تنقل')
          const rows = getRowsForReport(reportName)
          const rowMax = Math.max(...rows.map((item) => item.count), 1)

          return (
            <article className="panel report-chart-panel" key={`${reportName}-${reportIndex}`}>
              <div className="panel-heading">
                <div>
                  <span className="section-kicker">تقرير تحليلي</span>
                  <h2>{reportName}</h2>
                </div>
                {movementReport ? <FileArchive size={17} className="muted-icon" /> : <Activity size={17} className="muted-icon" />}
              </div>

              {movementReport ? (
                <div className="report-movement-list">
                  {metrics.latestMovements.map((movement, index) => (
                    <div className="report-movement-row" key={`${movement.caseId}-${movement.movedAt}-${index}`}>
                      <span className="report-movement-dot" />
                      <div>
                        <strong>{movement.subject}</strong>
                        <small>{movement.caseId} · {movement.from ? `${movement.from} ← ${movement.holder}` : `لدى ${movement.holder}`}</small>
                      </div>
                      <time className="tabular-nums">{formatDateTime(movement.movedAt)}</time>
                    </div>
                  ))}
                  {metrics.latestMovements.length === 0 && (
                    <p className="empty-inline">لا توجد حركات ملفات مسجلة.</p>
                  )}
                </div>
              ) : (
                <div className="category-bars">
                  {rows.map((item, index) => (
                    <div className="category-row" key={item.label}>
                      <div className="category-label">
                        <span>{item.label}</span>
                        <strong className="tabular-nums">{formatNumber(item.count)}</strong>
                      </div>
                      <div className="category-track">
                        <i className={`category-fill fill-${(index % 5) + 1}`} style={{ width: `${(item.count / rowMax) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                  {rows.length === 0 && <p className="empty-inline">لا توجد بيانات ضمن هذا النطاق.</p>}
                </div>
              )}
            </article>
          )
        })}

        <article className="panel report-chart-panel">
          <div className="panel-heading">
            <div>
              <span className="section-kicker">توزيع الحالات</span>
              <h2>القضايا حسب المسار</h2>
            </div>
            <FileText size={17} className="muted-icon" />
          </div>
          <div className="category-bars">
            {metrics.byStage.map((item, index) => {
              const stageMax = Math.max(...metrics.byStage.map((s) => s.count), 1)
              return (
                <div className="category-row" key={item.label}>
                  <div className="category-label">
                    <span>{item.label}</span>
                    <strong className="tabular-nums">{formatNumber(item.count)}</strong>
                  </div>
                  <div className="category-track">
                    <i className={`category-fill fill-${(index % 5) + 1}`} style={{ width: `${(item.count / stageMax) * 100}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
        </article>
      </section>

      <section className="panel report-footer-panel">
        <div className="report-footer-info">
          <FileText size={18} />
          <div>
            <strong>تقرير سجل القضايا الكامل</strong>
            <small>يشمل أرقام القضايا والمحاكم والحالة وحائز الملف بصيغة متوافقة مع Excel.</small>
          </div>
        </div>
        <button type="button" className="text-button" onClick={onExport}>
          تنزيل التقرير <ArrowDownToLine size={15} />
        </button>
      </section>
    </>
  )
}
