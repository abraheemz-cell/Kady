import { useState } from 'react'
import { ArrowLeft, ChevronDown, Clock3, FileArchive, UserRound } from 'lucide-react'
import { filterAndSortLocations } from '../utils/caseLogic.js'
import { formatDateTime, formatNumber } from '../utils/dateUtils.js'

export function LocationsPage({ cases, activeCourt, holderFilter, setHolderFilter, locationSort, setLocationSort, onMove, onSelect, canMoveFiles }) {
  const [drafts, setDrafts] = useState({})
  const orderedCases = filterAndSortLocations(cases, { holderFilter, locationSort, activeCourt })

  return (
    <>
      <section className="location-summary">
        <FileArchive size={20} />
        <div>
          <strong>حيازة ملف القضية</strong>
          <span>تُسجّل الحيازة لدى أمين السر أو القاضي فقط، ويُحفظ تاريخ كل تسليم في السجل.</span>
        </div>
        <span className="location-total tabular-nums">{formatNumber(orderedCases.length)} ملفات</span>
      </section>

      <section className="panel location-panel">
        <div className="panel-heading">
          <div>
            <span className="section-kicker">سجل التداول</span>
            <h2>حيازة الملفات</h2>
          </div>
          <div className="location-tools">
            <label className="select-tool">
              <span>الحائز</span>
              <select value={holderFilter} onChange={(event) => setHolderFilter(event.target.value)} aria-label="تصفية حسب حائز الملف">
                <option value="الكل">الكل</option>
                <option value="أمين السر">أمين السر</option>
                <option value="القاضي">القاضي</option>
              </select>
              <ChevronDown size={13} />
            </label>
            <label className="select-tool">
              <Clock3 size={14} />
              <select value={locationSort} onChange={(event) => setLocationSort(event.target.value)} aria-label="ترتيب حركات الملفات">
                <option value="latest">الأحدث نقلاً</option>
                <option value="oldest">الأقدم نقلاً</option>
              </select>
              <ChevronDown size={13} />
            </label>
          </div>
        </div>

        <div className="location-list">
          {orderedCases.map((item, index) => {
            const holder = item.fileHolder || (item.status === 'للحكم' ? 'القاضي' : 'أمين السر')
            const latestMovement = item.fileMovements?.[0]
            const nextHolder = drafts[item.id] ?? holder
            return (
              <div className="location-row custody-row" key={item.id}>
                <div className="archive-index tabular-nums">{String(index + 1).padStart(2, '0')}</div>
                <div className="location-case">
                  <button type="button" onClick={() => onSelect(item.id)}>{item.subject}</button>
                  <span>{item.id} · {item.court}</span>
                </div>
                <div className="custody-current">
                  <span className={`custody-label ${holder === 'القاضي' ? 'with-judge' : 'with-clerk'}`}>
                    <UserRound size={14} />لدى {holder}
                  </span>
                  <small className="tabular-nums">آخر نقل: {formatDateTime(latestMovement?.movedAt)}</small>
                </div>
                {canMoveFiles && (
                  <div className="location-edit-control">
                    <select
                      className="location-select"
                      value={nextHolder}
                      aria-label={`تحديد مستلم الملف ${item.id}`}
                      onChange={(event) => setDrafts((values) => ({ ...values, [item.id]: event.target.value }))}
                    >
                      <option value="أمين السر">أمين السر</option>
                      <option value="القاضي">القاضي</option>
                    </select>
                    <button
                      type="button"
                      className="icon-button save-location"
                      title="تسجيل نقل الملف"
                      aria-label={`تسجيل نقل الملف ${item.id}`}
                      disabled={nextHolder === holder}
                      onClick={() => onMove(item.id, nextHolder)}
                    >
                      <ArrowLeft size={15} />
                    </button>
                  </div>
                )}
              </div>
            )
          })}

          {orderedCases.length === 0 && (
            <div className="empty-state">
              <FileArchive size={28} />
              <strong>لا توجد ملفات مطابقة</strong>
              <span>جرّب تغيير الفلتر أو المحكمة النشطة لعرض الملفات.</span>
            </div>
          )}
        </div>
      </section>
    </>
  )
}
