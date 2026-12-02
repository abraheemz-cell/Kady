export const PERMISSION_DEFINITIONS = [
  { key: 'createCase', label: 'قيد قضية جديدة', description: 'إضافة قضايا جديدة إلى السجل' },
  { key: 'editCase', label: 'تعديل بيانات القضايا', description: 'تعديل الحقول الأساسية والمخصصة للقضايا' },
  { key: 'deleteCase', label: 'حذف القضايا', description: 'حذف ملفات القضايا والجلسات المرتبطة بها' },
  { key: 'manageSessions', label: 'إدارة الجلسات', description: 'جدولة وتعديل وحذف مواعيد الجلسات' },
  { key: 'moveFiles', label: 'نقل حيازة الملفات', description: 'تسليم واستلام الملف بين أمين السر والقاضي' },
  { key: 'changeWorkflow', label: 'تغيير المسار والحكم', description: 'تحديث مسار القضية وتسجيل الإجراء القضائي' },
  { key: 'viewReports', label: 'التقارير والتصدير', description: 'عرض صفحة التقارير وتصدير ملفات CSV' },
  { key: 'manageFields', label: 'إضافة وتعديل الحقول', description: 'إنشاء وتعديل وحذف حقول البيانات في لوحة التحكم' },
  { key: 'manageSettings', label: 'إعدادات النظام والمحاكم', description: 'إدارة المحاكم والأقسام والمسارات والنسخ الاحتياطي' },
  { key: 'manageUsers', label: 'تحديد الصلاحيات والمستخدمين', description: 'إدارة حسابات المستخدمين وتفعيل صلاحياتهم' },
]

export const PERMISSION_KEYS = PERMISSION_DEFINITIONS.map((item) => item.key)

export const ROLE_LABELS = {
  admin: 'مدير النظام',
  clerk: 'أمين السر',
  judge: 'القاضي',
}

export const ROLE_DEFAULT_PERMISSIONS = {
  admin: {
    createCase: true,
    editCase: true,
    deleteCase: true,
    manageSessions: true,
    moveFiles: true,
    changeWorkflow: true,
    viewReports: true,
    manageFields: true,
    manageSettings: true,
    manageUsers: true,
  },
  clerk: {
    createCase: true,
    editCase: true,
    deleteCase: false,
    manageSessions: true,
    moveFiles: true,
    changeWorkflow: true,
    viewReports: true,
    manageFields: false,
    manageSettings: false,
    manageUsers: false,
  },
  judge: {
    createCase: false,
    editCase: false,
    deleteCase: false,
    manageSessions: false,
    moveFiles: true,
    changeWorkflow: true,
    viewReports: true,
    manageFields: false,
    manageSettings: false,
    manageUsers: false,
  },
}

export function getRoleDefaultPermissions(role = 'clerk') {
  return { ...(ROLE_DEFAULT_PERMISSIONS[role] ?? ROLE_DEFAULT_PERMISSIONS.clerk) }
}

export function normalizePermissions(rawPermissions, role = 'clerk') {
  const defaults = getRoleDefaultPermissions(role)
  let parsed = rawPermissions

  if (typeof rawPermissions === 'string') {
    try {
      parsed = JSON.parse(rawPermissions)
    } catch {
      parsed = null
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return defaults
  }

  const next = { ...defaults }
  for (const key of PERMISSION_KEYS) {
    if (typeof parsed[key] === 'boolean') {
      next[key] = parsed[key]
    }
  }
  return next
}

export function countEnabledPermissions(permissions) {
  return PERMISSION_KEYS.filter((key) => Boolean(permissions?.[key])).length
}

export function canAccessControlPanel(permissions) {
  return Boolean(permissions?.manageUsers || permissions?.manageFields || permissions?.manageSettings)
}

export function getAvailableControlPanelTabs(permissions) {
  const tabs = []
  if (permissions?.manageUsers) tabs.push('المستخدمون والصلاحيات')
  if (permissions?.manageFields) tabs.push('الحقول والبيانات')
  if (permissions?.manageSettings) {
    tabs.push('الواجهات', 'الاستعلامات', 'المحاكم', 'الأقسام', 'أنواع القضايا', 'مسارات القضية', 'التقارير', 'البيانات', 'الخادم')
  }
  return tabs
}

export function hasOnlyWorkflowAndCustodyChanges(currentState, nextState, actorLabel) {
  if (!currentState || !nextState) return false
  for (const key of Object.keys(currentState)) {
    if (key !== 'cases' && JSON.stringify(currentState[key]) !== JSON.stringify(nextState[key])) {
      return false
    }
  }

  if (currentState.cases.length !== nextState.cases.length) return false
  const currentById = new Map(currentState.cases.map((item) => [item.id, item]))
  const editableCaseKeys = ['status', 'history', 'fileHolder', 'fileMovements']

  for (const nextCase of nextState.cases) {
    const previousCase = currentById.get(nextCase.id)
    if (!previousCase) return false
    const previousBase = { ...previousCase }
    const nextBase = { ...nextCase }
    for (const key of editableCaseKeys) {
      delete previousBase[key]
      delete nextBase[key]
    }
    if (JSON.stringify(previousBase) !== JSON.stringify(nextBase)) return false
    if (!nextState.workflowStages.includes(nextCase.status)) return false

    if (JSON.stringify(previousCase.status) !== JSON.stringify(nextCase.status)) {
      const event = nextCase.history?.[0]
      if (!event || event.by !== actorLabel || !event.recordedAt || !event.label.includes(nextCase.status)) {
        return false
      }
    }

    if (JSON.stringify(previousCase.fileHolder) !== JSON.stringify(nextCase.fileHolder)) {
      const movement = nextCase.fileMovements?.[0]
      if (!movement || movement.by !== actorLabel || movement.holder !== nextCase.fileHolder) {
        return false
      }
    }
  }

  return true
}
