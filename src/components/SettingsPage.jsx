import { useEffect, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileArchive,
  FileText,
  HardDrive,
  KeyRound,
  Pencil,
  Plus,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserRound,
  X,
} from 'lucide-react'
import { createUser, deleteUser, listUsers, testServerConnection, updateUser } from '../api.js'
import {
  ALL_CASE_COLUMNS,
  PAGE_TITLES,
  STANDARD_CASE_FIELDS,
  filterAndSortCases,
  getCaseFieldValue,
  paginateItems,
} from '../utils/caseLogic.js'
import { formatNumber } from '../utils/dateUtils.js'
import {
  PERMISSION_DEFINITIONS,
  ROLE_LABELS,
  countEnabledPermissions,
  getAvailableControlPanelTabs,
  getRoleDefaultPermissions,
  normalizePermissions,
} from '../utils/permissions.js'

const CONTROL_PANEL_FIELDS_PAGE_SIZE = 6

function getStatusClass(status) {
  if (status === 'مكتملة') return 'status-complete'
  if (status === 'مؤجلة') return 'status-postponed'
  if (status === 'للحكم') return 'status-judgment'
  return 'status-active'
}

export function SettingsPage(props) {
  const {
    settingsTab,
    setSettingsTab,
    permissions,
    currentUserId,
    onCurrentUserUpdated,
    cases = [],
    activeCourt = 'جميع المحاكم',
    onSelect,
    onEditCase,
    onNewCase,
    customFields,
    onAddCustomField,
    onRenameCustomField,
    onRemoveCustomField,
    visibleColumns,
    setVisibleColumns,
    savedQueries,
    setSavedQueries,
    courts,
    setCourts,
    departments,
    setDepartments,
    workflowStages,
    setWorkflowStages,
    caseTypes,
    setCaseTypes,
    reportOptions,
    setReportOptions,
    defaultPage,
    setDefaultPage,
    caseCount,
    sessionCount,
    onExportBackup,
    onImportBackup,
    notify,
    serverEndpoint,
    localMode,
    onSaveServerEndpoint,
  } = props

  const availableTabs = getAvailableControlPanelTabs(permissions)
  const activeTab = availableTabs.includes(settingsTab) ? settingsTab : (availableTabs[0] || '')
  const viewOptions = [...new Set([...ALL_CASE_COLUMNS, ...customFields])]

  useEffect(() => {
    if (activeTab && activeTab !== settingsTab) {
      setSettingsTab(activeTab)
    }
  }, [activeTab, settingsTab, setSettingsTab])

  return (
    <div className="admin-layout">
      <aside className="admin-rail">
        <div className="admin-rail-mark"><Settings2 size={20} /></div>
        <strong>لوحة التحكم</strong>
        <span>إدارة الصلاحيات وتعديل وإضافة حقول البيانات وتكوين النظام.</span>
        <div className="admin-access">
          <ShieldCheck size={16} />
          <div>
            <span>أقسامك المتاحة</span>
            <strong>{formatNumber(availableTabs.length)} أقسام مفعلة</strong>
          </div>
        </div>
      </aside>

      <section className="panel admin-panel">
        <div className="admin-panel-head">
          <div>
            <span className="section-kicker">إدارة مساحة العمل</span>
            <h2>لوحة التحكم والصلاحيات</h2>
          </div>
          <span className="saved-mark"><Check size={14} />يحفظ تلقائياً</span>
        </div>

        <div className="settings-tabs" role="tablist" aria-label="أقسام لوحة التحكم">
          {availableTabs.map((tab) => (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              className={activeTab === tab ? 'selected' : ''}
              key={tab}
              onClick={() => setSettingsTab(tab)}
            >
              {tab}
            </button>
          ))}
        </div>

        {activeTab === 'المستخدمون والصلاحيات' && (
          <UserManagement
            notify={notify}
            currentUserId={currentUserId}
            onCurrentUserUpdated={onCurrentUserUpdated}
          />
        )}

        {activeTab === 'الحقول والبيانات' && (
          <FieldsSettings
            cases={cases}
            activeCourt={activeCourt}
            customFields={customFields}
            visibleColumns={visibleColumns}
            setVisibleColumns={setVisibleColumns}
            onAddField={onAddCustomField}
            onRenameField={onRenameCustomField}
            onRemoveField={onRemoveCustomField}
            canCreateCase={Boolean(permissions?.createCase)}
            canEditCase={Boolean(permissions?.editCase)}
            onSelect={onSelect}
            onEditCase={onEditCase}
            onNewCase={onNewCase}
            notify={notify}
          />
        )}

        {activeTab === 'الواجهات' && (
          <div className="setting-content">
            <div className="setting-intro">
              <strong>تكوين واجهة العمل</strong>
              <span>اختيار صفحة البداية وأعمدة سجل القضايا.</span>
            </div>
            <label className="default-page-setting">
              <span>الصفحة الافتراضية عند الدخول</span>
              <select
                value={defaultPage}
                onChange={(event) => {
                  setDefaultPage(event.target.value)
                  notify('سيظهر التغيير عند الدخول التالي')
                }}
              >
                {Object.entries(PAGE_TITLES)
                  .filter(([id]) => id !== 'settings')
                  .map(([id, title]) => <option key={id} value={id}>{title}</option>)}
              </select>
            </label>
            <div className="setting-intro view-intro">
              <strong>أعمدة سجل القضايا</strong>
              <span>يمكن إضافة حقول القضية المخصصة إلى الجدول.</span>
            </div>
            <div className="check-grid">
              {viewOptions.map((item) => (
                <label key={item}>
                  <input
                    type="checkbox"
                    checked={visibleColumns.includes(item)}
                    onChange={(event) => {
                      const next = event.target.checked
                        ? [...visibleColumns, item]
                        : visibleColumns.filter((column) => column !== item)
                      if (next.length === 0) {
                        notify('يجب إبقاء عمود واحد على الأقل')
                        return
                      }
                      setVisibleColumns(next)
                    }}
                  />
                  <span>{item}</span>
                </label>
              ))}
            </div>
            <div className="setting-tip"><SlidersHorizontal size={15} />تُحفظ التغييرات وتظهر في السجل مباشرة.</div>
          </div>
        )}

        {activeTab === 'الاستعلامات' && (
          <QuerySettings queries={savedQueries} setQueries={setSavedQueries} workflowStages={workflowStages} notify={notify} />
        )}

        {activeTab === 'المحاكم' && (
          <SettingList
            title="المحاكم"
            description="تظهر المحاكم المسجلة في نماذج القيد وقائمة تبديل المحكمة وفلاتر التقارير."
            items={courts}
            setItems={setCourts}
            minItems={1}
            placeholder="اسم المحكمة"
            buttonLabel="إضافة محكمة"
            notify={notify}
          />
        )}

        {activeTab === 'الأقسام' && (
          <SettingList
            title="الدوائر والشعب"
            description="تظهر الأقسام المسجلة عند قيد القضية."
            items={departments}
            setItems={setDepartments}
            minItems={1}
            placeholder="اسم الدائرة أو الشعبة"
            buttonLabel="إضافة قسم"
            notify={notify}
          />
        )}

        {activeTab === 'أنواع القضايا' && (
          <SettingList
            title="أنواع القضايا"
            description="تُستخدم في نموذج القيد والبحث والتقارير."
            items={caseTypes}
            setItems={setCaseTypes}
            minItems={1}
            placeholder="نوع القضية"
            buttonLabel="إضافة نوع"
            notify={notify}
          />
        )}

        {activeTab === 'مسارات القضية' && (
          <SettingList
            title="مسارات القضية"
            description="تظهر المسارات هنا وفي بطاقة القضية وفلاتر السجل والتقارير."
            items={workflowStages}
            setItems={setWorkflowStages}
            minItems={1}
            protectedItems={props.workflowInUse}
            placeholder="اسم المسار"
            buttonLabel="إضافة مسار"
            notify={notify}
          />
        )}

        {activeTab === 'التقارير' && (
          <SettingList
            title="قوالب التقارير"
            description="أدر أسماء التقارير المتاحة في لوحة التقارير."
            items={reportOptions}
            setItems={setReportOptions}
            placeholder="اسم التقرير"
            buttonLabel="إضافة تقرير"
            notify={notify}
          />
        )}

        {activeTab === 'البيانات' && (
          <BackupSettings
            caseCount={caseCount}
            sessionCount={sessionCount}
            onExport={onExportBackup}
            onImport={onImportBackup}
          />
        )}

        {activeTab === 'الخادم' && (
          <ServerSettings
            endpoint={serverEndpoint}
            localMode={localMode}
            hasData={caseCount > 0 || sessionCount > 0}
            onSave={onSaveServerEndpoint}
          />
        )}

        <div className="permission-note">
          <ShieldCheck size={16} />
          <span><strong>نظام الصلاحيات:</strong> يتم التحكم بصلاحيات كل مستخدم بدقة من لوحة التحكم وتُطبق فوراً في جميع الشاشات.</span>
        </div>
      </section>
    </div>
  )
}

function PermissionsMatrix({
  permissions,
  onChange,
  lockManageUsers = false,
  idPrefix = 'perm',
}) {
  return (
    <div className="permissions-matrix">
      {PERMISSION_DEFINITIONS.map((def) => {
        const checked = Boolean(permissions[def.key])
        const disabled = lockManageUsers && def.key === 'manageUsers'
        return (
          <label
            key={def.key}
            htmlFor={`${idPrefix}-${def.key}`}
            className={`permission-toggle-card ${checked ? 'is-enabled' : ''} ${disabled ? 'is-locked' : ''}`}
          >
            <input
              id={`${idPrefix}-${def.key}`}
              type="checkbox"
              checked={checked}
              disabled={disabled}
              onChange={(event) => onChange(def.key, event.target.checked)}
            />
            <div>
              <strong>{def.label}</strong>
              <small>{disabled ? 'مقفل للحساب النشط لحماية الإدارة' : def.description}</small>
            </div>
          </label>
        )
      })}
    </div>
  )
}

function buildAllEnabledPermissions() {
  const all = {}
  for (const def of PERMISSION_DEFINITIONS) all[def.key] = true
  return all
}

function UserManagement({ notify, currentUserId, onCurrentUserUpdated }) {
  const [users, setUsers] = useState([])
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState('clerk')
  const [createPermissions, setCreatePermissions] = useState(() => getRoleDefaultPermissions('clerk'))
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState('')
  const [expandedUserId, setExpandedUserId] = useState('')
  const [draftPermissions, setDraftPermissions] = useState(null)
  const [savingPermissionsId, setSavingPermissionsId] = useState('')

  async function refreshUsers() {
    setLoading(true)
    try {
      const result = await listUsers()
      const normalized = (result.users || []).map((user) => ({
        ...user,
        permissions: normalizePermissions(user.permissions, user.role),
      }))
      setUsers(normalized)
      if (currentUserId) {
        const self = normalized.find((entry) => entry.id === currentUserId)
        if (self) onCurrentUserUpdated?.(self)
      }
    } catch (error) {
      notify(error.message || 'تعذر تحميل المستخدمين')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { refreshUsers() }, [])

  function handleRoleChangeOnCreate(nextRole) {
    setRole(nextRole)
    setCreatePermissions(getRoleDefaultPermissions(nextRole))
  }

  async function submit(event) {
    event.preventDefault()
    if (username.trim().length < 3) {
      notify('اسم المستخدم يجب أن يكون 3 أحرف على الأقل')
      return
    }
    if (password.length < 4) {
      notify('كلمة المرور يجب أن تكون 4 أحرف على الأقل')
      return
    }
    setSubmitting(true)
    try {
      await createUser(username.trim(), password, role, createPermissions)
      setUsername('')
      setPassword('')
      setRole('clerk')
      setCreatePermissions(getRoleDefaultPermissions('clerk'))
      notify('تمت إضافة المستخدم وصلاحياته بنجاح')
      await refreshUsers()
    } catch (error) {
      notify(error.message || 'تعذر إضافة المستخدم')
    } finally {
      setSubmitting(false)
    }
  }

  async function changeUser(id, changes, successMessage) {
    const previous = users
    setUsers((items) => items.map((item) => (item.id === id ? { ...item, ...changes } : item)))
    try {
      await updateUser(id, changes)
      await refreshUsers()
      notify(successMessage || (changes.role ? 'تم تحديث دور المستخدم وصلاحياته' : 'تم تحديث المستخدم'))
    } catch (error) {
      setUsers(previous)
      notify(error.message || 'تعذر تحديث المستخدم')
    }
  }

  function openPermissionsEditor(user) {
    if (expandedUserId === user.id) {
      setExpandedUserId('')
      setDraftPermissions(null)
      return
    }
    setExpandedUserId(user.id)
    setDraftPermissions(normalizePermissions(user.permissions, user.role))
  }

  async function saveUserPermissions(user) {
    if (!draftPermissions) return
    setSavingPermissionsId(user.id)
    try {
      await updateUser(user.id, { permissions: draftPermissions })
      setExpandedUserId('')
      setDraftPermissions(null)
      await refreshUsers()
      notify(`تم حفظ صلاحيات "${user.username}" بنجاح`)
    } catch (error) {
      notify(error.message || 'تعذر حفظ الصلاحيات')
    } finally {
      setSavingPermissionsId('')
    }
  }

  async function confirmRemoveUser(id) {
    try {
      await deleteUser(id)
      setConfirmDeleteId('')
      if (expandedUserId === id) {
        setExpandedUserId('')
        setDraftPermissions(null)
      }
      await refreshUsers()
      notify('تم حذف المستخدم')
    } catch (error) {
      notify(error.message || 'تعذر حذف المستخدم')
    }
  }

  return (
    <div className="setting-content user-management">
      <div className="setting-intro">
        <div>
          <strong>المستخدمون والصلاحيات</strong>
          <span>أنشئ الحسابات وحدد صلاحيات كل مستخدم بدقة في القضايا والجلسات والحقول والتقارير.</span>
        </div>
        <button type="button" className="button-secondary" onClick={refreshUsers} disabled={loading}>
          تحديث القائمة
        </button>
      </div>

      <form className="user-create-card" onSubmit={submit}>
        <div className="user-create-form">
          <label>
            <span>اسم المستخدم</span>
            <input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" placeholder="اسم الحساب" required />
          </label>
          <label>
            <span>كلمة المرور</span>
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={4} placeholder="4 أحرف على الأقل" required />
          </label>
          <label>
            <span>الدور الأساسي</span>
            <select value={role} onChange={(event) => handleRoleChangeOnCreate(event.target.value)}>
              <option value="clerk">أمين سر</option>
              <option value="judge">قاضٍ</option>
              <option value="admin">مدير نظام</option>
            </select>
          </label>
          <button type="submit" className="button-primary" disabled={submitting}>
            <Plus size={15} />{submitting ? 'جارٍ الإضافة...' : 'إضافة مستخدم'}
          </button>
        </div>

        <div className="user-create-permissions">
          <div className="permissions-header-bar">
            <div>
              <strong>صلاحيات الحساب الجديد ({formatNumber(countEnabledPermissions(createPermissions))} / {formatNumber(PERMISSION_DEFINITIONS.length)})</strong>
              <span>يمكنك تعديل الصلاحيات الافتراضية للدور قبل الحفظ.</span>
            </div>
            <div className="permissions-quick-actions">
              <button type="button" className="button-plain" onClick={() => setCreatePermissions(getRoleDefaultPermissions(role))}>
                افتراضي الدور
              </button>
              <button type="button" className="button-plain" onClick={() => setCreatePermissions(buildAllEnabledPermissions())}>
                تحديد الكل
              </button>
            </div>
          </div>
          <PermissionsMatrix
            idPrefix="create-perm"
            permissions={createPermissions}
            onChange={(key, value) => setCreatePermissions((prev) => ({ ...prev, [key]: value }))}
          />
        </div>
      </form>

      {loading ? <p className="empty-inline">جارٍ تحميل المستخدمين...</p> : (
        <div className="user-list">
          {users.map((user) => {
            const userPermissions = normalizePermissions(user.permissions, user.role)
            const enabledCount = countEnabledPermissions(userPermissions)
            const isExpanded = expandedUserId === user.id
            const isSelf = Boolean(currentUserId && user.id === currentUserId)

            return (
              <div className={`user-card-item ${isExpanded ? 'is-expanded' : ''}`} key={user.id}>
                <div className="user-row">
                  <span className="user-avatar"><UserRound size={16} /></span>
                  <div className="user-name">
                    <strong>{user.username}{isSelf ? ' (أنت)' : ''}</strong>
                    <small>{ROLE_LABELS[user.role] || user.role}</small>
                  </div>
                  <span className="permissions-count-badge tabular-nums">
                    <KeyRound size={13} />
                    {formatNumber(enabledCount)} / {formatNumber(PERMISSION_DEFINITIONS.length)} صلاحية
                  </span>
                  <label className="user-role-select">
                    <span>الدور</span>
                    <select
                      value={user.role}
                      aria-label={`دور ${user.username}`}
                      onChange={(event) => {
                        const nextRole = event.target.value
                        const nextPermissions = getRoleDefaultPermissions(nextRole)
                        if (isSelf) nextPermissions.manageUsers = true
                        if (isExpanded) setDraftPermissions(nextPermissions)
                        changeUser(user.id, { role: nextRole, permissions: nextPermissions }, 'تم تحديث دور المستخدم وصلاحياته')
                      }}
                    >
                      <option value="admin">مدير نظام</option>
                      <option value="clerk">أمين سر</option>
                      <option value="judge">قاضٍ</option>
                    </select>
                  </label>
                  <label className="user-active">
                    <input
                      type="checkbox"
                      checked={Boolean(user.active)}
                      disabled={isSelf}
                      onChange={(event) => changeUser(user.id, { active: event.target.checked }, 'تم تحديث حالة المستخدم')}
                    />
                    <span>{user.active ? 'نشط' : 'متوقف'}</span>
                  </label>
                  <button
                    type="button"
                    className={`button-secondary user-permissions-trigger ${isExpanded ? 'active' : ''}`}
                    aria-expanded={isExpanded}
                    onClick={() => openPermissionsEditor(user)}
                  >
                    <ShieldCheck size={14} />تحديد الصلاحيات
                  </button>
                  {confirmDeleteId === user.id ? (
                    <div className="inline-confirm">
                      <button type="button" className="icon-button confirm-danger" aria-label={`تأكيد حذف ${user.username}`} onClick={() => confirmRemoveUser(user.id)}>
                        <Check size={14} />
                      </button>
                      <button type="button" className="icon-button" aria-label="إلغاء" onClick={() => setConfirmDeleteId('')}>
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="icon-button user-delete"
                      aria-label={`حذف ${user.username}`}
                      title={isSelf ? 'لا يمكنك حذف حسابك النشط' : 'حذف المستخدم'}
                      disabled={isSelf}
                      onClick={() => setConfirmDeleteId(user.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>

                {isExpanded && draftPermissions && (
                  <div className="user-permissions-panel" aria-label={`صلاحيات ${user.username}`}>
                    <div className="permissions-header-bar">
                      <div>
                        <strong>صلاحيات المستخدم: {user.username}</strong>
                        <span>اختر الإجراءات والشاشات المسموحة لهذا الحساب ثم احفظ التعديلات.</span>
                      </div>
                      <div className="permissions-quick-actions">
                        <button
                          type="button"
                          className="button-plain"
                          onClick={() => {
                            const reset = getRoleDefaultPermissions(user.role)
                            if (isSelf) reset.manageUsers = true
                            setDraftPermissions(reset)
                          }}
                        >
                          افتراضي الدور
                        </button>
                        <button
                          type="button"
                          className="button-plain"
                          onClick={() => setDraftPermissions(buildAllEnabledPermissions())}
                        >
                          تحديد الكل
                        </button>
                      </div>
                    </div>

                    <PermissionsMatrix
                      idPrefix={`user-perm-${user.id}`}
                      permissions={draftPermissions}
                      lockManageUsers={isSelf}
                      onChange={(key, value) => setDraftPermissions((prev) => ({ ...prev, [key]: value }))}
                    />

                    <div className="user-permissions-actions">
                      <button
                        type="button"
                        className="button-plain"
                        onClick={() => { setExpandedUserId(''); setDraftPermissions(null) }}
                      >
                        إلغاء
                      </button>
                      <button
                        type="button"
                        className="button-primary"
                        disabled={savingPermissionsId === user.id}
                        onClick={() => saveUserPermissions(user)}
                      >
                        <Check size={14} />{savingPermissionsId === user.id ? 'جارٍ الحفظ...' : 'حفظ الصلاحيات'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
          {users.length === 0 && <p className="empty-inline">لا يوجد مستخدمون مسجلون.</p>}
        </div>
      )}
    </div>
  )
}

function ServerSettings({ endpoint, hasData, onSave }) {
  const currentEndpoint = endpoint || '/api'
  const [value, setValue] = useState(currentEndpoint)
  const [error, setError] = useState('')
  const [testResult, setTestResult] = useState('')
  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirmSwitch, setConfirmSwitch] = useState(false)

  useEffect(() => {
    setValue(endpoint || '/api')
  }, [endpoint])

  async function handleTestConnection(targetValue = value) {
    setError('')
    setTestResult('')
    setTesting(true)
    try {
      const result = await testServerConnection(targetValue)
      setTestResult(`تم الاتصال بالخادم بنجاح (${formatNumber(result.latencyMs)} مللي ثانية) · ${result.endpoint}`)
    } catch (testError) {
      setError(testError.message || 'تعذر الاتصال بالخادم.')
    } finally {
      setTesting(false)
    }
  }

  async function applySave(nextValue = value) {
    setError('')
    setTestResult('')
    setSaving(true)
    try {
      await onSave(nextValue)
    } catch (saveError) {
      setError(saveError.message || 'تعذر حفظ إعدادات الخادم.')
      setSaving(false)
    }
  }

  function submit(event) {
    event.preventDefault()
    const normalized = value.trim().replace(/\/+$/, '') || '/api'
    if (normalized !== currentEndpoint && hasData && !confirmSwitch) {
      setConfirmSwitch(true)
      return
    }
    applySave(normalized)
  }

  const isDefaultCloudEndpoint = currentEndpoint === '/api'

  return (
    <div className="setting-content">
      <div className="setting-intro">
        <div>
          <strong>إعدادات الخادم السحابي المشترك</strong>
          <span>التطبيق متصل بقاعدة البيانات المشتركة عبر الإنترنت، ويمكنك فحص الاتصال أو ربطه بعنوان خادم آخر عند الحاجة.</span>
        </div>
      </div>

      <div className="server-status-card">
        <div className="server-status-meta">
          <span className="server-status-badge">
            <ShieldCheck size={15} />
            {isDefaultCloudEndpoint ? 'الخادم السحابي الافتراضي نشط' : 'خادم مخصص متصل'}
          </span>
          <strong dir="ltr">{currentEndpoint}</strong>
        </div>
        <button
          type="button"
          className="button-secondary"
          disabled={testing || saving}
          onClick={() => handleTestConnection(value)}
        >
          <Server size={15} />
          {testing ? 'جارٍ الفحص...' : 'اختبار الاتصال'}
        </button>
      </div>

      <form className="setting-add-form server-settings-form" onSubmit={submit}>
        <label className="server-input-label">
          <span>عنوان API للخادم</span>
          <input
            type="text"
            dir="ltr"
            value={value}
            onChange={(event) => {
              setValue(event.target.value)
              setConfirmSwitch(false)
              setError('')
              setTestResult('')
            }}
            placeholder="/api أو https://server.example/api"
            autoComplete="url"
          />
        </label>
        <div className="server-actions-row">
          {value.trim() !== '/api' && (
            <button
              type="button"
              className="button-plain"
              disabled={saving || testing}
              onClick={() => {
                setValue('/api')
                setConfirmSwitch(false)
                setError('')
                setTestResult('')
              }}
            >
              استعادة الافتراضي (/api)
            </button>
          )}
          <button type="submit" className="button-primary" disabled={saving || testing}>
            <Check size={15} />
            {saving ? 'جارٍ الحفظ...' : 'حفظ وتطبيق'}
          </button>
        </div>
      </form>

      {confirmSwitch && (
        <div className="inline-warning-box" role="alert">
          <span>تغيير عنوان الخادم سيبدّل الحسابات والبيانات المعروضة إلى الخادم الجديد.</span>
          <div className="inline-warning-actions">
            <button type="button" className="button-plain" onClick={() => setConfirmSwitch(false)}>إلغاء</button>
            <button type="button" className="button-primary" onClick={() => applySave(value.trim().replace(/\/+$/, '') || '/api')}>
              متابعة وتبديل الخادم
            </button>
          </div>
        </div>
      )}

      {testResult && (
        <p className="server-test-feedback" role="status">
          <Check size={15} />
          <span>{testResult}</span>
        </p>
      )}
      {error && <p className="login-error" role="alert">{error}</p>}

      <p className="setting-tip">
        <HardDrive size={15} />
        استخدم <code>/api</code> للربط المباشر بقاعدة البيانات السحابية المشتركة، أو أدخل رابط <code>HTTPS</code> ينتهي بـ <code>/api</code> للربط بخادم مستقل.
      </p>
    </div>
  )
}

function FieldsSettings({
  cases,
  activeCourt,
  customFields,
  visibleColumns,
  setVisibleColumns,
  onAddField,
  onRenameField,
  onRemoveField,
  canCreateCase,
  canEditCase,
  onSelect,
  onEditCase,
  onNewCase,
  notify,
}) {
  const [newName, setNewName] = useState('')
  const [editingField, setEditingField] = useState('')
  const [editValue, setEditValue] = useState('')
  const [fieldSearch, setFieldSearch] = useState('')
  const [tablePage, setTablePage] = useState(1)
  const [fieldsViewMode, setFieldsViewMode] = useState('cards')

  const allFields = [...STANDARD_CASE_FIELDS, ...customFields]
  const scopedCases = filterAndSortCases(cases, { search: fieldSearch, activeCourt, caseSort: 'newest' })
  const paginated = paginateItems(scopedCases, tablePage, CONTROL_PANEL_FIELDS_PAGE_SIZE)

  useEffect(() => {
    setTablePage(1)
  }, [activeCourt, fieldSearch, cases.length])

  function submitAdd(event) {
    event.preventDefault()
    if (onAddField(newName)) setNewName('')
  }

  function saveRename(oldName) {
    if (onRenameField(oldName, editValue)) {
      setEditingField('')
      setEditValue('')
    }
  }

  function toggleColumn(field, checked) {
    const next = checked
      ? [...visibleColumns, field]
      : visibleColumns.filter((column) => column !== field)
    if (next.length === 0) {
      notify('يجب إبقاء عمود واحد على الأقل')
      return
    }
    setVisibleColumns(next)
  }

  return (
    <div className="setting-content">
      <div className="setting-intro">
        <div>
          <strong>إضافة وتعديل حقول القضية المخصصة</strong>
          <span>أضف حقول بيانات جديدة أو عدّل أسماءها هنا في لوحة التحكم، وتظهر تلقائياً في السجل الشامل ونموذج القيد وبطاقة القضية.</span>
        </div>
      </div>

      <form className="setting-add-form" onSubmit={submitAdd}>
        <input
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
          placeholder="مثال: رقم الوارد"
          aria-label="اسم حقل جديد"
        />
        <button type="submit" className="button-secondary"><Plus size={15} />إضافة حقل</button>
      </form>

      <div className="setting-items">
        {customFields.map((field) => (
          <div className="setting-item" key={field}>
            {editingField === field ? (
              <input
                className="setting-edit-input"
                value={editValue}
                onChange={(event) => setEditValue(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); saveRename(field) } }}
                aria-label={`تعديل اسم ${field}`}
              />
            ) : (
              <span>
                <i />
                <strong>{field}<small>حقل مخصص قابل للتعديل والحذف</small></strong>
              </span>
            )}
            <label className="field-visibility-toggle">
              <input
                type="checkbox"
                checked={visibleColumns.includes(field)}
                onChange={(event) => toggleColumn(field, event.target.checked)}
              />
              <span>في السجل</span>
            </label>
            {editingField === field ? (
              <button type="button" className="icon-button edit-setting" aria-label="حفظ تعديل الحقل" onClick={() => saveRename(field)}>
                <Check size={14} />
              </button>
            ) : (
              <button
                type="button"
                className="icon-button edit-setting"
                aria-label={`تعديل ${field}`}
                title={`تعديل ${field}`}
                onClick={() => { setEditingField(field); setEditValue(field) }}
              >
                <Pencil size={13} />
              </button>
            )}
            <button
              type="button"
              className="icon-button remove-setting"
              aria-label={`حذف ${field}`}
              title={`حذف ${field}`}
              onClick={() => {
                if (editingField === field) setEditingField('')
                onRemoveField(field)
              }}
            >
              <X size={14} />
            </button>
          </div>
        ))}
        {customFields.length === 0 && <p className="empty-inline">لا توجد حقول مخصصة مضافة بعد. استخدم الحقل أعلاه لإضافة أول حقل مخصص.</p>}
      </div>

      <div className="setting-intro">
        <div>
          <strong>الحقول الأساسية للنظام ({formatNumber(STANDARD_CASE_FIELDS.length)})</strong>
          <span>الحقول المدمجة في سجل القضايا وإظهارها كأعمدة في جدول القضايا.</span>
        </div>
      </div>

      <div className="standard-fields-grid">
        {STANDARD_CASE_FIELDS.map((field) => (
          <div className="standard-field-card" key={field}>
            <div>
              <strong>{field}</strong>
              <small>حقل أساسي</small>
            </div>
            <label className="field-visibility-toggle">
              <input
                type="checkbox"
                checked={visibleColumns.includes(field)}
                onChange={(event) => toggleColumn(field, event.target.checked)}
              />
              <span>عمود في السجل</span>
            </label>
          </div>
        ))}
      </div>

      <section className="all-fields-panel control-panel-fields" aria-label="سجل البيانات الشامل لجميع الحقول">
        <div className="panel-heading all-fields-heading">
          <div>
            <span className="section-kicker">عرض وتحرير البيانات الكامل</span>
            <h3>سجل جميع حقول البيانات في لوحة التحكم</h3>
            <p className="all-fields-summary tabular-nums">
              {formatNumber(STANDARD_CASE_FIELDS.length)} حقلاً أساسياً · {formatNumber(customFields.length)} حقل مخصص · {formatNumber(scopedCases.length)} سجل
            </p>
          </div>
          <div className="all-fields-actions">
            <div className="segmented-toggle" role="group" aria-label="طريقة عرض الحقول">
              <button
                type="button"
                className={fieldsViewMode === 'cards' ? 'active' : ''}
                onClick={() => setFieldsViewMode('cards')}
              >
                بطاقات شاملة
              </button>
              <button
                type="button"
                className={fieldsViewMode === 'table' ? 'active' : ''}
                onClick={() => setFieldsViewMode('table')}
              >
                جدول الأعمدة
              </button>
            </div>
            {canCreateCase && onNewCase && (
              <button type="button" className="button-primary" onClick={onNewCase}>
                <Plus size={15} />إضافة قضية جديدة
              </button>
            )}
          </div>
        </div>

        <div className="all-fields-toolbar">
          <label className="table-search all-fields-search">
            <Search size={15} />
            <input
              value={fieldSearch}
              onChange={(event) => setFieldSearch(event.target.value)}
              placeholder="ابحث في جميع الحقول..."
              aria-label="بحث في جميع الحقول"
            />
          </label>
        </div>

        <div className="dashboard-fields-strip" aria-label="قائمة الحقول النشطة">
          {STANDARD_CASE_FIELDS.map((field) => (
            <span className="field-tag" key={field}>{field}</span>
          ))}
          {customFields.map((field) => (
            <span className="field-tag custom-field-tag" key={field}>{field} · مخصص</span>
          ))}
        </div>

        {fieldsViewMode === 'cards' ? (
          <div className="all-fields-cards-list">
            {paginated.items.map((item) => (
              <article className="comprehensive-case-card" key={item.id}>
                <div className="comprehensive-card-head">
                  <div className="comprehensive-card-title">
                    <span className="case-number tabular-nums">{item.id}</span>
                    <strong>{item.subject}</strong>
                  </div>
                  <div className="comprehensive-card-controls">
                    <span className={`status-badge ${getStatusClass(item.status)}`}>{item.status}</span>
                    {canEditCase && onEditCase && (
                      <button type="button" className="table-edit-btn" onClick={() => onEditCase(item)}>
                        <Pencil size={13} />تعديل جميع الحقول
                      </button>
                    )}
                    {onSelect && (
                      <button type="button" className="button-plain" onClick={() => onSelect(item.id)}>
                        <Eye size={14} />عرض الملف
                      </button>
                    )}
                  </div>
                </div>
                <div className="comprehensive-fields-grid">
                  {allFields
                    .filter((field) => field !== 'رقم القضية' && field !== 'الموضوع' && field !== 'الحالة')
                    .map((field) => (
                      <div key={field} className={`comprehensive-field-cell ${customFields.includes(field) ? 'is-custom' : ''}`}>
                        <span>{field}</span>
                        <strong className={field.includes('تاريخ') || field.includes('جلسة') || field.includes('نقل') ? 'tabular-nums' : ''}>
                          {getCaseFieldValue(item, field)}
                        </strong>
                      </div>
                    ))}
                </div>
              </article>
            ))}
            {paginated.items.length === 0 && (
              <div className="empty-state compact-empty">
                <FileText size={26} />
                <strong>{fieldSearch.trim() ? 'لا توجد سجلات مطابقة' : 'لا توجد بيانات قضايا بعد'}</strong>
                <span>{fieldSearch.trim() ? 'جرّب تعديل كلمة البحث.' : 'أضف قضية جديدة لعرض وتحرير جميع الحقول هنا.'}</span>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="table-scroll comprehensive-table-scroll desktop-only-table">
              <table className="cases-table comprehensive-table">
                <thead>
                  <tr>
                    {allFields.map((field) => (
                      <th key={field}>{field}</th>
                    ))}
                    <th className="sticky-actions-col">إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.items.map((item) => (
                    <tr key={item.id} onClick={() => onSelect?.(item.id)}>
                      {allFields.map((field) => {
                        const value = getCaseFieldValue(item, field)
                        if (field === 'رقم القضية') {
                          return <td key={field} className="tabular-nums"><span className="case-number">{value}</span></td>
                        }
                        if (field === 'الموضوع') {
                          return <td key={field}><strong className="subject-cell">{value}</strong></td>
                        }
                        if (field === 'الحالة') {
                          return (
                            <td key={field}>
                              <span className={`status-badge ${getStatusClass(value)}`}>{value}</span>
                            </td>
                          )
                        }
                        if (field === 'حائز الملف') {
                          return (
                            <td key={field}>
                              <span className={`custody-label ${value === 'القاضي' ? 'with-judge' : 'with-clerk'}`}>{value}</span>
                            </td>
                          )
                        }
                        return (
                          <td key={field} className={field.includes('تاريخ') || field.includes('جلسة') || field.includes('نقل') ? 'tabular-nums' : ''}>
                            {value}
                          </td>
                        )
                      })}
                      <td className="sticky-actions-col" onClick={(event) => event.stopPropagation()}>
                        <div className="row-actions-group">
                          {canEditCase && onEditCase && (
                            <button
                              type="button"
                              className="table-edit-btn"
                              aria-label={`تعديل ${item.id}`}
                              onClick={() => onEditCase(item)}
                            >
                              <Pencil size={13} />تعديل
                            </button>
                          )}
                          {onSelect && (
                            <button
                              type="button"
                              className="row-more"
                              aria-label={`عرض ${item.id}`}
                              title="عرض ملف القضية"
                              onClick={() => onSelect(item.id)}
                            >
                              <Eye size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {paginated.items.length === 0 && (
                    <tr>
                      <td className="empty-table" colSpan={allFields.length + 1}>
                        <div className="empty-state compact-empty">
                          <FileText size={26} />
                          <strong>{fieldSearch.trim() ? 'لا توجد سجلات مطابقة' : 'لا توجد بيانات قضايا بعد'}</strong>
                          <span>{fieldSearch.trim() ? 'جرّب تعديل كلمة البحث.' : 'أضف قضية جديدة لعرض وتحرير جميع الحقول هنا.'}</span>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="mobile-case-cards">
              {paginated.items.map((item) => (
                <article className="mobile-case-card mobile-comprehensive-card" key={item.id}>
                  <div className="mobile-card-top">
                    <span className="case-number tabular-nums">{item.id}</span>
                    <span className={`status-badge ${getStatusClass(item.status)}`}>{item.status}</span>
                  </div>
                  <strong>{item.subject}</strong>
                  <div className="mobile-all-fields-grid">
                    {allFields
                      .filter((field) => field !== 'رقم القضية' && field !== 'الموضوع' && field !== 'الحالة')
                      .map((field) => (
                        <div key={field} className="mobile-field-cell">
                          <span>{field}</span>
                          <strong>{getCaseFieldValue(item, field)}</strong>
                        </div>
                      ))}
                  </div>
                  <div className="mobile-card-actions">
                    {canEditCase && onEditCase && (
                      <button type="button" className="button-secondary" onClick={() => onEditCase(item)}>
                        <Pencil size={14} />تعديل البيانات
                      </button>
                    )}
                    {onSelect && (
                      <button type="button" className="button-plain" onClick={() => onSelect(item.id)}>
                        <Eye size={14} />فتح الملف
                      </button>
                    )}
                  </div>
                </article>
              ))}
              {paginated.items.length === 0 && (
                <p className="empty-inline">{fieldSearch.trim() ? 'لا توجد سجلات مطابقة للبحث.' : 'لا توجد قضايا مسجلة بعد.'}</p>
              )}
            </div>
          </>
        )}

        {paginated.totalItems > 0 && (
          <div className="table-foot">
            <span className="tabular-nums">
              عرض {formatNumber(paginated.startIndex)}–{formatNumber(paginated.endIndex)} من أصل {formatNumber(paginated.totalItems)} سجل
            </span>
            <div className="pagination">
              <button
                type="button"
                disabled={paginated.currentPage <= 1}
                aria-label="الصفحة السابقة"
                onClick={() => setTablePage((p) => Math.max(1, p - 1))}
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
                onClick={() => setTablePage((p) => Math.min(paginated.totalPages, p + 1))}
              >
                <ChevronLeft size={16} />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

function SettingList({ title, description, items, setItems, minItems = 0, protectedItems = [], placeholder, buttonLabel, notify }) {
  const [value, setValue] = useState('')
  const [editingIndex, setEditingIndex] = useState(null)
  const [editValue, setEditValue] = useState('')

  function addItem(event) {
    event.preventDefault()
    const clean = value.trim()
    if (!clean) {
      notify('أدخل اسم العنصر أولاً')
      return
    }
    if (items.includes(clean)) {
      notify('هذا العنصر موجود بالفعل')
      return
    }
    setItems([...items, clean])
    setValue('')
    notify('تمت الإضافة وسيتم الحفظ تلقائياً')
  }

  function saveEdit(index) {
    const clean = editValue.trim()
    if (!clean) {
      notify('لا يمكن ترك الاسم فارغاً')
      return
    }
    if (items.includes(clean) && items[index] !== clean) {
      notify('هذا الاسم موجود بالفعل')
      return
    }
    setItems(items.map((item, itemIndex) => (itemIndex === index ? clean : item)))
    setEditingIndex(null)
    setEditValue('')
    notify('تم تحديث العنصر')
  }

  return (
    <div className="setting-content">
      <div className="setting-intro">
        <div>
          <strong>{title}</strong>
          <span>{description}</span>
        </div>
      </div>
      <form className="setting-add-form" onSubmit={addItem}>
        <input value={value} onChange={(event) => setValue(event.target.value)} placeholder={placeholder} />
        <button type="submit" className="button-secondary"><Plus size={15} />{buttonLabel}</button>
      </form>
      <div className="setting-items">
        {items.map((item, index) => {
          const inUse = protectedItems.includes(item)
          const cannotDelete = items.length <= minItems || inUse
          return (
            <div className="setting-item" key={`${item}-${index}`}>
              {editingIndex === index ? (
                <input
                  className="setting-edit-input"
                  value={editValue}
                  onChange={(event) => setEditValue(event.target.value)}
                  onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); saveEdit(index) } }}
                  aria-label={`تعديل ${item}`}
                />
              ) : (
                <span>
                  <i />
                  <strong>{item}{inUse && <small className="setting-item-note">قيد الاستخدام</small>}</strong>
                </span>
              )}
              {editingIndex === index ? (
                <button type="button" className="icon-button edit-setting" aria-label="حفظ التعديل" onClick={() => saveEdit(index)}>
                  <Check size={14} />
                </button>
              ) : (
                <button
                  type="button"
                  className="icon-button edit-setting"
                  aria-label={`تعديل ${item}`}
                  title={inUse ? 'لا يمكن تغيير عنصر مستخدم في قضايا' : `تعديل ${item}`}
                  disabled={inUse}
                  onClick={() => { setEditingIndex(index); setEditValue(item) }}
                >
                  <Pencil size={13} />
                </button>
              )}
              <button
                type="button"
                className="icon-button remove-setting"
                aria-label={`حذف ${item}`}
                title={inUse ? 'لا يمكن حذف عنصر مستخدم في قضايا' : items.length <= minItems ? 'يجب إبقاء عنصر واحد على الأقل' : `حذف ${item}`}
                disabled={cannotDelete}
                onClick={() => {
                  if (cannotDelete) return
                  setItems(items.filter((_, itemIndex) => itemIndex !== index))
                  setEditingIndex(null)
                  notify('تم حذف العنصر')
                }}
              >
                <X size={14} />
              </button>
            </div>
          )
        })}
        {items.length === 0 && <p className="empty-inline">لا توجد عناصر مضافة.</p>}
      </div>
    </div>
  )
}

function QuerySettings({ queries, setQueries, workflowStages, notify }) {
  const [name, setName] = useState('')
  const [term, setTerm] = useState('')
  const [status, setStatus] = useState('الكل')
  const [sort, setSort] = useState('session')
  const [editingId, setEditingId] = useState('')

  function saveQuery(event) {
    event.preventDefault()
    const cleanName = name.trim()
    if (!cleanName) return
    const query = { id: editingId || `query-${Date.now()}`, name: cleanName, term: term.trim(), status, sort }
    setQueries((items) => (editingId ? items.map((item) => (item.id === editingId ? query : item)) : [...items, query]))
    setName('')
    setTerm('')
    setStatus('الكل')
    setSort('session')
    setEditingId('')
    notify(editingId ? 'تم تحديث الاستعلام' : 'تم حفظ الاستعلام')
  }

  function editQuery(query) {
    setEditingId(query.id)
    setName(query.name)
    setTerm(query.term)
    setStatus(query.status)
    setSort(query.sort)
  }

  return (
    <div className="setting-content">
      <div className="setting-intro">
        <div>
          <strong>استعلامات قابلة للتطبيق</strong>
          <span>احفظ عبارة البحث والحالة والترتيب ثم اخترها مباشرة من سجل القضايا.</span>
        </div>
      </div>

      <form className="query-builder" onSubmit={saveQuery}>
        <label>اسم الاستعلام<input value={name} onChange={(event) => setName(event.target.value)} placeholder="مثال: القضايا المؤجلة" required /></label>
        <label>عبارة البحث<input value={term} onChange={(event) => setTerm(event.target.value)} placeholder="اسم طرف أو موضوع" /></label>
        <label>
          الحالة
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option>الكل</option>
            {workflowStages.map((stage) => <option key={stage}>{stage}</option>)}
          </select>
        </label>
        <label>
          الترتيب
          <select value={sort} onChange={(event) => setSort(event.target.value)}>
            <option value="session">موعد الجلسة</option>
            <option value="newest">الأحدث قيداً</option>
            <option value="caseNumber">رقم القضية</option>
            <option value="subject">الموضوع</option>
          </select>
        </label>
        <div className="query-builder-actions">
          <button type="submit" className="button-secondary">
            <Check size={14} />{editingId ? 'حفظ التعديل' : 'حفظ الاستعلام'}
          </button>
          {editingId && (
            <button type="button" className="button-plain" onClick={() => { setEditingId(''); setName(''); setTerm('') }}>
              إلغاء
            </button>
          )}
        </div>
      </form>

      <div className="setting-items">
        {queries.map((query) => (
          <div className="setting-item query-setting-item" key={query.id}>
            <span>
              <i />
              <strong>
                {query.name}
                <small>{query.status} · {query.term || 'كل العبارات'} · {query.sort === 'session' ? 'موعد الجلسة' : query.sort === 'caseNumber' ? 'رقم القضية' : query.sort === 'newest' ? 'الأحدث قيداً' : 'الموضوع'}</small>
              </strong>
            </span>
            <button type="button" className="icon-button edit-setting" aria-label={`تعديل ${query.name}`} onClick={() => editQuery(query)}>
              <Pencil size={13} />
            </button>
            <button
              type="button"
              className="icon-button remove-setting"
              aria-label={`حذف ${query.name}`}
              onClick={() => {
                setQueries((items) => items.filter((item) => item.id !== query.id))
                if (editingId === query.id) setEditingId('')
                notify('تم حذف الاستعلام')
              }}
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

function BackupSettings({ caseCount, sessionCount, onExport, onImport }) {
  const fileInput = useRef(null)
  return (
    <div className="setting-content backup-content">
      <div className="setting-intro">
        <div>
          <strong>نسخة بيانات النظام</strong>
          <span>صدّر نسخة JSON تشمل القضايا والجلسات والحقول والمحاكم والاستعلامات والإعدادات.</span>
        </div>
      </div>

      <div className="backup-stats">
        <div><strong className="tabular-nums">{formatNumber(caseCount)}</strong><span>قضايا</span></div>
        <div><strong className="tabular-nums">{formatNumber(sessionCount)}</strong><span>جلسات</span></div>
        <span className="saved-mark"><Check size={14} />الحفظ في هذا الجهاز</span>
      </div>

      <div className="backup-actions">
        <button type="button" className="button-secondary" onClick={onExport}>
          <ArrowDownToLine size={15} />تنزيل نسخة احتياطية
        </button>
        <button type="button" className="button-secondary" onClick={() => fileInput.current?.click()}>
          <FileArchive size={15} />استعادة من ملف
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) onImport(file)
            event.target.value = ''
          }}
        />
      </div>
      <p className="backup-warning"><ShieldCheck size={14} />الاستعادة تستبدل بيانات مساحة العمل الحالية ببيانات الملف المحدد.</p>
    </div>
  )
}

export function AccessNotice({
  title = 'هذه المساحة مخصصة للحسابات المخوّلة',
  description = 'يمكنك الاطلاع على القضايا وفق صلاحيتك، بينما تظل لوحة التحكم وبعض الإجراءات محصورة بالحسابات المصرّح لها.',
}) {
  return (
    <section className="panel access-panel">
      <div className="access-mark"><ShieldCheck size={25} /></div>
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
    </section>
  )
}
