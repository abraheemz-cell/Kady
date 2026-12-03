import { useEffect, useState } from 'react'
import { ArrowUpDown, ChevronDown, ChevronLeft, ChevronRight, FileText, MoreHorizontal, Pencil, Plus, RotateCcw, Search, SlidersHorizontal } from 'lucide-react'
import { paginateItems } from '../utils/caseLogic.js'
import { formatDate, formatDateTime, formatHijriDate, formatNumber } from '../utils/dateUtils.js'

const PAGE_SIZE = 10

function getStatusClass(status) {
  if (status === 'مكتملة') return 'status-complete'
  if (status === 'مؤجلة') return 'status-postponed'
  if (status === 'للحكم') return 'status-judgment'
  return 'status-active'
}

export function CasesPage({
  cases,
  search,
  setSearch,
  statusFilter,
  setStatusFilter,
  caseSort,
  setCaseSort,
  workflowStages,
  savedQueries,
  activeQueryId,
  onApplyQuery,
  customFields,
  visibleColumns,
  onSelect,
  onEditCase,
  canCreateCase,
  canEditCase,
  onNewCase,
  onResetFilters,
}) {
  const [page, setPage] = useState(1)

  useEffect(() => {
    setPage(1)
  }, [cases.length, search, statusFilter, caseSort, activeQueryId])

  const paginated = paginateItems(cases, page, PAGE_SIZE)
  const hasFilters = Boolean(search.trim() || statusFilter !== 'الكل' || activeQueryId)

  function renderColumn(item, column) {
    if (column === 'رقم القضية') {
      return (
        <td key={column}>
          <span className="case-number tabular-nums">{item.id}</span>
          <small className="cell-subtext">{item.level} · {item.type}</small>
        </td>
      )
    }
    if (column === 'الموضوع') {
      return (
        <td key={column}>
          <strong className="subject-cell">{item.subject}</strong>
          <small className="cell-subtext">{item.plaintiff} ضد {item.defendant}</small>
        </td>
      )
    }
    if (column === 'المحكمة') {
      return (
        <td key={column}>
          {item.court}
          <small className="cell-subtext">{item.room}</small>
        </td>
      )
    }
    if (column === 'الحالة') {
      return (
        <td key={column}>
          <span className={`status-badge ${getStatusClass(item.status)}`}>{item.status}</span>
        </td>
      )
    }
    if (column === 'الجلسة القادمة') return <td key={column} className="tabular-nums">{formatDate(item.session)}</td>
    if (column === 'تاريخ القيد') return <td key={column} className="tabular-nums">{formatHijriDate(item.registeredAt)}</td>
    if (column === 'حائز الملف') {
      const holder = item.fileHolder || 'أمين السر'
      return (
        <td key={column}>
          <span className={`custody-label ${holder === 'القاضي' ? 'with-judge' : 'with-clerk'}`}>{holder}</span>
        </td>
      )
    }
    if (column === 'آخر نقل للملف') return <td key={column} className="tabular-nums">{formatDateTime(item.fileMovements?.[0]?.movedAt)}</td>
    if (column === 'المدعي') return <td key={column}>{item.plaintiff}</td>
    if (column === 'المدعى عليه') return <td key={column}>{item.defendant}</td>
    if (column === 'نوع القضية') return <td key={column}>{item.type}</td>
    if (column === 'الدائرة') return <td key={column}>{item.room}</td>
    if (column === 'درجة التقاضي') return <td key={column}>{item.level || 'ابتدائية'}</td>
    if (column === 'الأولوية') return <td key={column}>{item.priority || 'عادي'}</td>
    if (customFields.includes(column)) return <td key={column}>{item.customData?.[column] || '—'}</td>
    return null
  }

  return (
    <section className="panel register-panel">
      <div className="register-toolbar">
        <div className="record-count">
          <strong className="tabular-nums">{formatNumber(cases.length)}</strong>
          <span>قضية في السجل</span>
        </div>

        <div className="table-tools">
          <label className="table-search">
            <Search size={15} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="ابحث في السجل..."
              aria-label="بحث في سجل القضايا"
            />
          </label>

          <label className="select-tool">
            <SlidersHorizontal size={15} />
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="تصفية حسب مسار القضية">
              <option value="الكل">كل المسارات</option>
              {workflowStages.map((stage) => <option key={stage} value={stage}>{stage}</option>)}
            </select>
            <ChevronDown size={13} />
          </label>

          <label className="select-tool sort-tool">
            <ArrowUpDown size={14} />
            <select value={caseSort} onChange={(event) => setCaseSort(event.target.value)} aria-label="ترتيب القضايا">
              <option value="session">موعد الجلسة</option>
              <option value="newest">الأحدث قيداً</option>
              <option value="caseNumber">رقم القضية</option>
              <option value="subject">الموضوع</option>
            </select>
            <ChevronDown size={13} />
          </label>

          <label className="select-tool query-tool">
            <FileText size={14} />
            <select value={activeQueryId} aria-label="تطبيق استعلام محفوظ" onChange={(event) => onApplyQuery(event.target.value)}>
              <option value="">استعلام محفوظ</option>
              {savedQueries.map((query) => <option key={query.id} value={query.id}>{query.name}</option>)}
            </select>
            <ChevronDown size={13} />
          </label>

          {hasFilters && (
            <button type="button" className="button-plain reset-filter-btn" onClick={onResetFilters}>
              <RotateCcw size={14} />مسح الفلاتر
            </button>
          )}
        </div>
      </div>

      <div className="table-scroll desktop-only-table">
        <table className="cases-table">
          <thead>
            <tr>
              {visibleColumns.map((column) => <th key={column}>{column}</th>)}
              <th aria-label="إجراءات" />
            </tr>
          </thead>
          <tbody>
            {paginated.items.map((item) => (
              <tr key={item.id} onClick={() => onSelect(item.id)}>
                {visibleColumns.map((column) => renderColumn(item, column))}
                <td onClick={(event) => event.stopPropagation()}>
                  <div className="row-actions-group">
                    {canEditCase && onEditCase && (
                      <button
                        type="button"
                        className="row-more"
                        aria-label={`تعديل ${item.id}`}
                        title="تعديل بيانات القضية"
                        onClick={() => onEditCase(item)}
                      >
                        <Pencil size={15} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="row-more"
                      aria-label={`تفاصيل ${item.id}`}
                      title="تفاصيل القضية"
                      onClick={() => onSelect(item.id)}
                    >
                      <MoreHorizontal size={18} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {paginated.items.length === 0 && (
              <tr>
                <td className="empty-table" colSpan={visibleColumns.length + 1}>
                  <div className="empty-state compact-empty">
                    <FileText size={26} />
                    <strong>{hasFilters ? 'لا توجد قضايا مطابقة للبحث' : 'لا توجد قضايا مسجلة بعد'}</strong>
                    <span>{hasFilters ? 'جرّب تعديل كلمات البحث أو إلغاء التصفية.' : 'ابدأ بقيد قضية جديدة لإظهارها في السجل.'}</span>
                    {hasFilters ? (
                      <button type="button" className="button-secondary" onClick={onResetFilters}>إعادة ضبط الفلاتر</button>
                    ) : canCreateCase && (
                      <button type="button" className="button-primary" onClick={onNewCase}><Plus size={15} />قيد قضية جديدة</button>
                    )}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mobile-case-cards">
        {paginated.items.map((item) => (
          <button type="button" className="mobile-case-card" key={item.id} onClick={() => onSelect(item.id)}>
            <div className="mobile-card-top">
              <span className="case-number tabular-nums">{item.id}</span>
              <span className={`status-badge ${getStatusClass(item.status)}`}>{item.status}</span>
            </div>
            <strong>{item.subject}</strong>
            <span className="mobile-card-parties">{item.plaintiff} ضد {item.defendant}</span>
            <div className="mobile-card-meta">
              <span>{item.court}</span>
              <span className="tabular-nums">{formatDate(item.session)}</span>
            </div>
          </button>
        ))}
        {paginated.items.length === 0 && (
          <div className="empty-state compact-empty">
            <FileText size={26} />
            <strong>{hasFilters ? 'لا توجد قضايا مطابقة' : 'لا توجد قضايا مسجلة بعد'}</strong>
            {hasFilters ? (
              <button type="button" className="button-secondary" onClick={onResetFilters}>إعادة ضبط الفلاتر</button>
            ) : canCreateCase && (
              <button type="button" className="button-primary" onClick={onNewCase}><Plus size={15} />قيد قضية جديدة</button>
            )}
          </div>
        )}
      </div>

      <div className="table-foot">
        <span className="tabular-nums">
          {paginated.totalItems === 0
            ? 'لا توجد سجلات معروضة'
            : `عرض ${formatNumber(paginated.startIndex)}–${formatNumber(paginated.endIndex)} من أصل ${formatNumber(paginated.totalItems)} قضية`}
        </span>
        <div className="pagination">
          <button
            type="button"
            disabled={paginated.currentPage <= 1}
            aria-label="الصفحة السابقة"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronRight size={16} />
          </button>
          <span className="pagination-current tabular-nums">
            {formatNumber(paginated.currentPage)} / {formatNumber(paginated.totalPages)}
          </span>
          <button
            type="button"
            disabled={paginated.currentPage >= paginated.totalPages}
            aria-label="الصفحة التالية"
            onClick={() => setPage((p) => Math.min(paginated.totalPages, p + 1))}
          >
            <ChevronLeft size={16} />
          </button>
        </div>
      </div>
    </section>
  )
}
