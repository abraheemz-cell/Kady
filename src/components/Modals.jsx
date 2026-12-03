import { useEffect, useState } from 'react'
import { CalendarDays, Check, FileArchive, Plus, X } from 'lucide-react'
import { CASE_LEVELS, CASE_PRIORITIES, generateNextCaseId } from '../utils/caseLogic.js'
import {
  HIJRI_MONTHS,
  formatHijriDate,
  formatNumber,
  getHijriDaysInMonth,
  getHijriParts,
  getTodayIso,
  hijriToGregorianIso,
} from '../utils/dateUtils.js'

export function Modal({ title, subtitle, onClose, children }) {
  useEffect(() => {
    function handleKey(event) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal-window" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-heading">
          <div>
            <h2 id="modal-title">{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>
        {children}
      </section>
    </div>
  )
}

export function CaseModal({
  onClose,
  onSave,
  caseTypes,
  courts,
  departments,
  workflowStages = [],
  customFields = [],
  onAddField,
  existingCases = [],
  activeCourt,
  item,
}) {
  const todayIso = getTodayIso()
  const defaultCourt = activeCourt && activeCourt !== 'جميع المحاكم' ? activeCourt : (courts[0] ?? '')
  const defaultStage = workflowStages.includes('منظورة') ? 'منظورة' : (workflowStages[0] || 'مقيدة')

  const [form, setForm] = useState(() => ({
    id: item?.id ?? generateNextCaseId(existingCases),
    subject: item?.subject ?? '',
    type: item?.type ?? caseTypes[0] ?? '',
    court: item?.court ?? defaultCourt,
    plaintiff: item?.plaintiff ?? '',
    defendant: item?.defendant ?? '',
    room: item?.room ?? departments[0] ?? '',
    level: item?.level ?? CASE_LEVELS[0],
    priority: item?.priority ?? CASE_PRIORITIES[0],
    status: item?.status ?? defaultStage,
    registeredAt: item?.registeredAt ? String(item.registeredAt).slice(0, 10) : todayIso,
    session: item?.session ?? '',
  }))
  const [customData, setCustomData] = useState(item?.customData ?? {})
  const [newFieldName, setNewFieldName] = useState('')
  const [error, setError] = useState('')

  const change = (key) => (event) => {
    setError('')
    setForm((value) => ({ ...value, [key]: event.target.value }))
  }

  const hijriParts = getHijriParts(form.registeredAt || todayIso) || getHijriParts(todayIso) || { year: 1448, month: 6, day: 23 }
  const hijriDaysInMonth = getHijriDaysInMonth(hijriParts.year, hijriParts.month)
  const hijriYears = Array.from({ length: 61 }, (_, index) => 1400 + index)
  if (!hijriYears.includes(hijriParts.year)) {
    hijriYears.push(hijriParts.year)
    hijriYears.sort((a, b) => a - b)
  }

  function updateHijriRegisteredAt(nextYear, nextMonth, nextDay) {
    setError('')
    const maxDay = getHijriDaysInMonth(nextYear, nextMonth)
    const clampedDay = Math.min(Math.max(1, nextDay), maxDay)
    const nextIso = hijriToGregorianIso(nextYear, nextMonth, clampedDay)
    setForm((value) => ({ ...value, registeredAt: nextIso }))
  }

  function handleInlineFieldAdd() {
    if (!onAddField) return
    const ok = onAddField(newFieldName)
    if (ok) setNewFieldName('')
  }

  return (
    <Modal
      title={item ? 'تعديل جميع بيانات القضية' : 'قيد قضية جديدة'}
      subtitle={item ? `${item.id} · يمكنك تعديل كافة الحقول الأساسية والمخصصة.` : 'أدخل كافة البيانات الأساسية والمخصصة للقضية.'}
      onClose={onClose}
    >
      <form
        className="modal-form"
        onSubmit={(event) => {
          event.preventDefault()
          setError('')
          const result = onSave({ ...form, customData }, item?.id)
          if (result && result.ok === false) {
            setError(result.error || 'تعذر حفظ بيانات القضية')
          }
        }}
      >
        <label>
          رقم القضية
          <input
            required
            className="tabular-nums"
            value={form.id}
            onChange={change('id')}
            placeholder="مثال: ق م 143/2026"
          />
        </label>
        <label>
          نوع القضية
          <select required value={form.type} onChange={change('type')}>
            {[...new Set([form.type, ...caseTypes].filter(Boolean))].map((type) => <option key={type}>{type}</option>)}
          </select>
        </label>
        <label className="form-wide">
          موضوع القضية
          <input required value={form.subject} onChange={change('subject')} placeholder="مثال: مطالبة بمستحقات عقد توريد" />
        </label>
        <div className="modal-field form-wide">
          <span className="modal-field-label">تاريخ القيد (هجري)</span>
          <div className="hijri-date-selects">
            <select
              aria-label="يوم تاريخ القيد الهجري"
              className="tabular-nums"
              value={hijriParts.day}
              onChange={(event) => updateHijriRegisteredAt(hijriParts.year, hijriParts.month, Number(event.target.value))}
            >
              {Array.from({ length: hijriDaysInMonth }, (_, index) => index + 1).map((dayNum) => (
                <option key={dayNum} value={dayNum}>{formatNumber(dayNum)}</option>
              ))}
            </select>
            <select
              aria-label="شهر تاريخ القيد الهجري"
              value={hijriParts.month}
              onChange={(event) => updateHijriRegisteredAt(hijriParts.year, Number(event.target.value), hijriParts.day)}
            >
              {HIJRI_MONTHS.map((monthName, index) => (
                <option key={monthName} value={index + 1}>{monthName}</option>
              ))}
            </select>
            <select
              aria-label="سنة تاريخ القيد الهجري"
              className="tabular-nums"
              value={hijriParts.year}
              onChange={(event) => updateHijriRegisteredAt(Number(event.target.value), hijriParts.month, hijriParts.day)}
            >
              {hijriYears.map((yr) => (
                <option key={yr} value={yr}>{yr} هـ</option>
              ))}
            </select>
          </div>
          <small className="hijri-equiv-note tabular-nums">
            {formatHijriDate(form.registeredAt)} · الموافق ميلادياً {form.registeredAt}
          </small>
        </div>
        <label>
          المحكمة
          <select required value={form.court} onChange={change('court')}>
            {[...new Set([form.court, ...courts].filter(Boolean))].map((court) => <option key={court}>{court}</option>)}
          </select>
        </label>
        <label>
          الدائرة
          <select required value={form.room} onChange={change('room')}>
            {[...new Set([form.room, ...departments].filter(Boolean))].map((department) => <option key={department}>{department}</option>)}
          </select>
        </label>
        <label>
          المدعي
          <input required value={form.plaintiff} onChange={change('plaintiff')} placeholder="اسم المدعي" />
        </label>
        <label>
          المدعى عليه
          <input required value={form.defendant} onChange={change('defendant')} placeholder="اسم المدعى عليه" />
        </label>
        <label>
          درجة التقاضي
          <select value={form.level} onChange={change('level')}>
            {[...new Set([form.level, ...CASE_LEVELS].filter(Boolean))].map((lvl) => <option key={lvl}>{lvl}</option>)}
          </select>
        </label>
        <label>
          الحالة
          <select value={form.status} onChange={change('status')}>
            {[...new Set([form.status, ...workflowStages].filter(Boolean))].map((stage) => <option key={stage}>{stage}</option>)}
          </select>
        </label>
        <label>
          الأولوية
          <select value={form.priority} onChange={change('priority')}>
            {CASE_PRIORITIES.map((priority) => <option key={priority}>{priority}</option>)}
          </select>
        </label>
        <label>
          موعد الجلسة القادمة (اختياري)
          <input type="date" value={form.session} onChange={change('session')} />
        </label>

        {customFields.map((field) => (
          <label key={field}>
            {field}
            <input
              value={customData[field] ?? ''}
              onChange={(event) => setCustomData((values) => ({ ...values, [field]: event.target.value }))}
              placeholder={`أدخل ${field}`}
            />
          </label>
        ))}

        {onAddField && (
          <div className="modal-inline-field-adder">
            <span>إضافة حقل بيانات مخصص جديد</span>
            <div>
              <input
                type="text"
                value={newFieldName}
                onChange={(event) => setNewFieldName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    handleInlineFieldAdd()
                  }
                }}
                placeholder="اسم الحقل الجديد (مثال: رقم الوارد)"
                aria-label="اسم حقل جديد"
              />
              <button type="button" className="button-secondary" onClick={handleInlineFieldAdd}>
                <Plus size={14} />إضافة حقل
              </button>
            </div>
          </div>
        )}

        {error && <p className="login-error form-wide" role="alert">{error}</p>}

        <div className="form-hint">
          <FileArchive size={15} />
          {item ? 'يبقى سجل حيازة الملف وتنقلاته محفوظاً.' : 'تُسجّل الحيازة الأولية لدى أمين السر عند القيد.'}
        </div>
        <div className="modal-actions">
          <button type="button" className="button-plain" onClick={onClose}>إلغاء</button>
          <button type="submit" className="button-primary">
            {item ? <Check size={16} /> : <Plus size={16} />}
            {item ? 'حفظ التعديلات' : 'قيد القضية'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function SessionModal({ cases, session, onClose, onSave, onNewCase }) {
  const todayIso = getTodayIso()
  const [form, setForm] = useState({
    caseId: session?.caseId ?? cases[0]?.id ?? '',
    date: session?.date ?? todayIso,
    time: session?.time ?? '09:00',
  })
  const change = (key) => (event) => setForm((value) => ({ ...value, [key]: event.target.value }))

  return (
    <Modal
      title={session ? 'تعديل موعد الجلسة' : 'جدولة جلسة'}
      subtitle={session ? `تحديث موعد جلسة القضية ${session.caseId}` : 'اربط الموعد بملف قضية قائم.'}
      onClose={onClose}
    >
      {cases.length === 0 ? (
        <div className="empty-state compact-empty">
          <CalendarDays size={26} />
          <strong>لا توجد قضايا مسجلة</strong>
          <span>يجب قيد قضية واحدة على الأقل قبل جدولة موعد جلسة.</span>
          <div className="empty-actions">
            <button type="button" className="button-plain" onClick={onClose}>إلغاء</button>
            {onNewCase && <button type="button" className="button-primary" onClick={onNewCase}><Plus size={15} />قيد قضية جديدة</button>}
          </div>
        </div>
      ) : (
        <form
          className="modal-form"
          onSubmit={(event) => {
            event.preventDefault()
            onSave(form, session?.id)
          }}
        >
          <label className="form-wide">
            القضية
            <select required value={form.caseId} disabled={Boolean(session)} onChange={change('caseId')}>
              {cases.map((item) => (
                <option key={item.id} value={item.id}>{item.id} · {item.subject}</option>
              ))}
            </select>
          </label>
          <label>
            تاريخ الجلسة
            <input type="date" required value={form.date} onChange={change('date')} />
          </label>
          <label>
            وقت الجلسة
            <input type="time" required value={form.time} onChange={change('time')} />
          </label>
          <div className="form-hint">
            <CalendarDays size={15} />
            {session ? 'سيتم تحديث الموعد في الأجندة ومسار القضية.' : 'سيُضاف الموعد إلى أجندة المحكمة ومسار القضية.'}
          </div>
          <div className="modal-actions">
            <button type="button" className="button-plain" onClick={onClose}>إلغاء</button>
            <button type="submit" className="button-primary">
              <CalendarDays size={16} />{session ? 'حفظ التعديل' : 'حفظ الموعد'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
