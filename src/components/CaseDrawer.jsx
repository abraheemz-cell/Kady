import { useEffect, useState } from 'react'
import { Activity, ArrowLeft, Check, FileText, Gavel, Pencil, ShieldCheck, Trash2, UserRound, X } from 'lucide-react'
import { formatDate, formatDateTime, formatHijriDate, formatNumber } from '../utils/dateUtils.js'

export function CaseDrawer({
  item,
  role,
  permissions,
  workflowStages,
  customFields,
  onClose,
  onUpdate,
  onMove,
  onWorkflowChange,
  onEdit,
  onDelete,
  onNotify,
}) {
  const [ruling, setRuling] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const isJudge = role === 'judge'
  const canEditCase = permissions ? permissions.editCase : role !== 'judge'
  const canDeleteCase = permissions ? permissions.deleteCase : role !== 'judge'
  const canChangeWorkflow = permissions ? permissions.changeWorkflow : true
  const canMoveFiles = permissions ? permissions.moveFiles : true

  const fileHolder = item.fileHolder || (item.status === 'للحكم' ? 'القاضي' : 'أمين السر')
  const [nextHolder, setNextHolder] = useState(fileHolder)
  const fileMovements = item.fileMovements ?? []
  const customEntries = customFields.map((field) => ({ field, value: item.customData?.[field] || '—' }))

  useEffect(() => {
    setNextHolder(fileHolder)
  }, [fileHolder, item.id])

  useEffect(() => {
    function handleKey(event) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])

  return (
    <div className="drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <aside className="case-drawer" role="dialog" aria-modal="true" aria-label="تفاصيل القضية">
        <div className="drawer-print-header">
          <div className="print-report-brand">
            <span className="brand-mark"><Gavel size={19} /></span>
            <span><strong>نظام إدارة القضايا</strong><small>الجمهورية اليمنية · {item.court}</small></span>
          </div>
          <div><strong>تقرير ملف القضية</strong><span>{item.id} · {item.court}</span></div>
        </div>

        <div className="drawer-top">
          <span><FileText size={16} /> ملف القضية</span>
          <div className="drawer-top-actions">
            {canEditCase && (
              <button type="button" className="icon-button" onClick={onEdit} aria-label="تعديل بيانات القضية" title="تعديل بيانات القضية">
                <Pencil size={15} />
              </button>
            )}
            {canDeleteCase && (
              confirmDelete ? (
                <div className="inline-confirm">
                  <button
                    type="button"
                    className="icon-button confirm-danger"
                    aria-label="تأكيد حذف القضية"
                    title="تأكيد الحذف"
                    onClick={() => onDelete(item.id)}
                  >
                    <Check size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="إلغاء الحذف"
                    onClick={() => setConfirmDelete(false)}
                  >
                    <X size={15} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="icon-button danger-ghost"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="حذف القضية"
                  title="حذف القضية"
                >
                  <Trash2 size={15} />
                </button>
              )
            )}
            <button type="button" className="icon-button" onClick={onClose} aria-label="إغلاق">
              <X size={18} />
            </button>
          </div>
        </div>

        {confirmDelete && canDeleteCase && (
          <div className="drawer-delete-banner" role="alert">
            <span>هل تريد حذف هذه القضية وجميع السجلات المرتبطة بها (الجلسات، سجل التنقلات، والأحداث)؟</span>
            <div>
              <button type="button" className="button-plain" onClick={() => setConfirmDelete(false)}>إلغاء</button>
              <button type="button" className="button-danger" onClick={() => onDelete(item.id)}>حذف نهائي</button>
            </div>
          </div>
        )}

        <div className="drawer-scroll">
          <span className="drawer-case-number tabular-nums">{item.id}</span>
          <h2>{item.subject}</h2>
          <div className="drawer-badges">
            <span className={`status-badge ${item.status === 'مكتملة' ? 'status-complete' : item.status === 'مؤجلة' ? 'status-postponed' : item.status === 'للحكم' ? 'status-judgment' : 'status-active'}`}>
              {item.status}
            </span>
            <span className="drawer-meta-tag">{item.type}</span>
            <span className="drawer-meta-tag">{item.level}</span>
          </div>

          <div className="drawer-divider" />

          <section className="drawer-section workflow-stage-editor">
            <div className="drawer-section-title">
              <h3>مسار القضية الحالي</h3>
              <Activity size={15} />
            </div>
            {canChangeWorkflow ? (
              <>
                <label className="workflow-stage-select">
                  <span>تحديث المسار</span>
                  <select value={item.status} onChange={(event) => onWorkflowChange(item.id, event.target.value)}>
                    {[...new Set([item.status, ...workflowStages])].map((stage) => <option key={stage}>{stage}</option>)}
                  </select>
                </label>
                <small className="workflow-stage-note">يُسجل كل تغيير بتاريخ ووقت وهوية المستخدم.</small>
              </>
            ) : (
              <small className="workflow-stage-note">المسار الحالي: {item.status} (عرض فقط وفق صلاحيات الحساب).</small>
            )}
          </section>

          <section className="drawer-section">
            <div className="drawer-section-title">
              <h3>جميع بيانات القضية</h3>
              {canEditCase ? (
                <button type="button" className="text-button" onClick={onEdit}>
                  <Pencil size={13} />تعديل الحقول
                </button>
              ) : (
                <span>{item.court}</span>
              )}
            </div>
            <div className="detail-grid">
              <div><span>المحكمة</span><strong>{item.court}</strong></div>
              <div><span>تاريخ القيد</span><strong className="tabular-nums">{formatHijriDate(item.registeredAt)}</strong></div>
              <div><span>المدعي</span><strong>{item.plaintiff}</strong></div>
              <div><span>المدعى عليه</span><strong>{item.defendant}</strong></div>
              <div><span>الدائرة</span><strong>{item.room}</strong></div>
              <div><span>درجة التقاضي</span><strong>{item.level || 'ابتدائية'}</strong></div>
              <div><span>القائم بالقيد</span><strong>{item.clerk}</strong></div>
              <div><span>موعد الجلسة</span><strong className="tabular-nums">{formatDate(item.session)}</strong></div>
              <div><span>الأولوية</span><strong>{item.priority}</strong></div>
              {customEntries.map(({ field, value }) => (
                <div key={field}><span>{field}</span><strong>{value}</strong></div>
              ))}
            </div>
          </section>

          <section className="drawer-section location-editor">
            <div className="drawer-section-title">
              <h3>حيازة الملف الحالية</h3>
              <span className={`custody-label ${fileHolder === 'القاضي' ? 'with-judge' : 'with-clerk'}`}>
                <UserRound size={13} />لدى {fileHolder}
              </span>
            </div>
            {canMoveFiles ? (
              <>
                <div className="location-edit-row">
                  <select value={nextHolder} onChange={(event) => setNextHolder(event.target.value)} aria-label="تحديد حائز الملف">
                    <option value="أمين السر">أمين السر</option>
                    <option value="القاضي">القاضي</option>
                  </select>
                  <button
                    type="button"
                    className="button-secondary transfer-button"
                    disabled={nextHolder === fileHolder}
                    onClick={() => onMove(item.id, nextHolder)}
                  >
                    <ArrowLeft size={14} />تسجيل التسليم
                  </button>
                </div>
                <small className="custody-policy">الحيازة محصورة بين أمين السر والقاضي.</small>
              </>
            ) : (
              <small className="custody-policy">لا يملك حسابك صلاحية نقل حيازة الملفات.</small>
            )}
          </section>

          <section className="drawer-section timeline-section file-movement-history">
            <div className="drawer-section-title">
              <h3>سجل تنقل الملف</h3>
              <span className="tabular-nums">{formatNumber(fileMovements.length)} حركات</span>
            </div>
            <div className="timeline">
              {fileMovements.map((movement, index) => (
                <div className="timeline-entry" key={`${movement.movedAt}-${index}`}>
                  <span className={`timeline-marker ${index === 0 ? 'current' : ''}`}><i /></span>
                  <div>
                    <strong>{movement.from ? `نقل الملف من ${movement.from} إلى ${movement.holder}` : `تسجيل الملف لدى ${movement.holder}`}</strong>
                    <span className="tabular-nums">{formatDateTime(movement.movedAt)} · سجله {movement.by}</span>
                  </div>
                </div>
              ))}
              {fileMovements.length === 0 && <p className="empty-inline">لا توجد حركات مسجلة بعد.</p>}
            </div>
          </section>

          <section className="drawer-section timeline-section">
            <div className="drawer-section-title">
              <h3>سجل أحداث القضية</h3>
              <span className="tabular-nums">{formatNumber(item.history.length)} تحديثات</span>
            </div>
            <div className="timeline">
              {item.history.map((event, index) => (
                <div className="timeline-entry" key={`${event.recordedAt || event.date}-${index}`}>
                  <span className={`timeline-marker ${index === 0 ? 'current' : ''}`}><i /></span>
                  <div>
                    <strong>{event.label}</strong>
                    <span className="tabular-nums">{event.recordedAt ? formatDateTime(event.recordedAt) : event.date} · {event.by}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {isJudge && canChangeWorkflow && (
            <section className="drawer-section ruling-section">
              <div className="drawer-section-title">
                <h3>تحديث قضائي</h3>
                <Gavel size={16} />
              </div>
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  if (!ruling.trim()) return
                  const targetComplete = workflowStages.includes('مكتملة') ? 'مكتملة' : item.status
                  onUpdate(item.id, { status: targetComplete }, `تسجيل الحكم: ${ruling.trim()}`)
                  setRuling('')
                  onNotify('تم تسجيل الحكم في مسار القضية')
                }}
              >
                <label htmlFor="ruling-text">ملخص الحكم أو الإجراء</label>
                <textarea
                  id="ruling-text"
                  value={ruling}
                  onChange={(event) => setRuling(event.target.value)}
                  placeholder="اكتب ملخص الإجراء القضائي..."
                  rows="3"
                />
                <button type="submit" className="button-primary" disabled={!ruling.trim()}>
                  <Gavel size={15} />تسجيل الإجراء
                </button>
              </form>
            </section>
          )}

          <div className="drawer-access-note">
            <ShieldCheck size={15} />
            <span>تظهر أزرار التعديل والحذف والنقل وتغيير المسار وفق الصلاحيات المحددة للحساب.</span>
          </div>
        </div>
      </aside>
    </div>
  )
}
