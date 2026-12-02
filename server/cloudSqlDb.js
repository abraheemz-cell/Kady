import { eq } from 'drizzle-orm'
import { db } from '../src/db/index.ts'
import { auditLog, caseRecords, hearings, users, workspaceState } from '../src/db/schema.ts'
import { normalizePermissions } from '../src/utils/permissions.js'

const defaultState = {
  cases: [],
  sessions: [],
  customFields: [],
  visibleColumns: ['رقم القضية', 'الموضوع', 'المحكمة', 'الحالة', 'الجلسة القادمة', 'حائز الملف'],
  savedQueries: [],
  caseTypes: ['مدني', 'تجاري', 'أحوال شخصية', 'جزائي', 'إداري'],
  courts: ['محكمة غرب الأمانة', 'محكمة جنوب الأمانة', 'محكمة تعز الابتدائية', 'محكمة صيرة الابتدائية'],
  departments: ['الدائرة المدنية الأولى', 'الدائرة التجارية الأولى', 'دائرة الأحوال الشخصية'],
  workflowStages: ['مقيدة', 'منظورة', 'مؤجلة', 'للحكم', 'مكتملة'],
  reportOptions: ['القضايا بحسب النوع', 'الجلسات بحسب الدائرة', 'الملفات المنقولة'],
  defaultPage: 'dashboard',
}

export async function getWorkspaceState() {
  try {
    const rows = await db.select().from(workspaceState).where(eq(workspaceState.singleton, 1)).limit(1)
    if (rows.length === 0) {
      const initialJson = JSON.stringify(defaultState)
      await db.insert(workspaceState).values({
        singleton: 1,
        stateJson: initialJson,
        version: 1,
      })
      return { state: defaultState, version: 1 }
    }
    return { state: JSON.parse(rows[0].stateJson), version: rows[0].version }
  } catch (error) {
    console.error('getWorkspaceState failed:', error)
    throw new Error('تعذر تحميل بيانات النظام من قاعدة البيانات السحابية.', { cause: error })
  }
}

export async function replaceWorkspaceState(state, expectedVersion, userId) {
  try {
    const currentRows = await db.select().from(workspaceState).where(eq(workspaceState.singleton, 1)).limit(1)
    const current = currentRows[0]
    if (!current || current.version !== expectedVersion) {
      const error = new Error('عُدلت البيانات من جهاز آخر.')
      error.status = 409
      error.code = 'VERSION_CONFLICT'
      throw error
    }

    const nextVersion = current.version + 1
    const nextStateJson = JSON.stringify(state)
    const now = new Date()

    await db.update(workspaceState)
      .set({
        stateJson: nextStateJson,
        version: nextVersion,
        updatedAt: now,
      })
      .where(eq(workspaceState.singleton, 1))

    if (Array.isArray(state.cases)) {
      for (const item of state.cases) {
        if (!item?.id) continue
        await db.insert(caseRecords)
          .values({
            caseId: item.id,
            subject: item.subject || '',
            court: item.court || '',
            caseType: item.type || '',
            status: item.status || 'مقيدة',
            fileHolder: item.fileHolder || 'أمين السر',
            nextSession: item.session || null,
            dataJson: JSON.stringify(item),
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: caseRecords.caseId,
            set: {
              subject: item.subject || '',
              court: item.court || '',
              caseType: item.type || '',
              status: item.status || 'مقيدة',
              fileHolder: item.fileHolder || 'أمين السر',
              nextSession: item.session || null,
              dataJson: JSON.stringify(item),
              updatedAt: now,
            },
          })
      }
    }

    if (Array.isArray(state.sessions)) {
      for (const item of state.sessions) {
        if (!item?.id || !item?.caseId) continue
        await db.insert(hearings)
          .values({
            sessionId: item.id,
            caseId: item.caseId,
            sessionDate: item.date || '',
            sessionTime: item.time || '09:00',
            status: item.status || 'قادمة',
            dataJson: JSON.stringify(item),
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: hearings.sessionId,
            set: {
              caseId: item.caseId,
              sessionDate: item.date || '',
              sessionTime: item.time || '09:00',
              status: item.status || 'قادمة',
              dataJson: JSON.stringify(item),
              updatedAt: now,
            },
          })
      }
    }

    await recordAudit(userId, 'workspace.update', 'workspace', String(nextVersion), { version: nextVersion })

    return { state, version: nextVersion, updatedAt: now.toISOString() }
  } catch (error) {
    if (error.code === 'VERSION_CONFLICT') throw error
    console.error('replaceWorkspaceState failed:', error)
    throw new Error('فشل حفظ البيانات المشتركة في قاعدة البيانات.', { cause: error })
  }
}

export async function hasUsers() {
  try {
    const rows = await db.select({ id: users.id }).from(users).limit(1)
    return rows.length > 0
  } catch (error) {
    console.error('hasUsers query failed:', error)
    return false
  }
}

export async function findUserByUsername(username) {
  try {
    const rows = await db.select().from(users).where(eq(users.username, username.trim().toLowerCase())).limit(1)
    return rows[0] || null
  } catch (error) {
    console.error('findUserByUsername failed:', error)
    return null
  }
}

export async function findUserById(id) {
  try {
    const numericId = Number(id)
    if (!Number.isInteger(numericId)) return null
    const rows = await db.select().from(users).where(eq(users.id, numericId)).limit(1)
    return rows[0] || null
  } catch (error) {
    console.error('findUserById failed:', error)
    return null
  }
}

export async function findUserByUid(uid) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1)
    return rows[0] || null
  } catch (error) {
    console.error('findUserByUid failed:', error)
    return null
  }
}

export async function listUsers() {
  try {
    const rows = await db.select().from(users)
    return rows.map((user) => ({
      id: String(user.id),
      uid: user.uid,
      username: user.username,
      email: user.email,
      role: user.role,
      active: user.active,
      created_at: user.createdAt?.toISOString?.() || new Date().toISOString(),
      permissions_json: user.permissionsJson,
    }))
  } catch (error) {
    console.error('listUsers failed:', error)
    return []
  }
}

export async function createUserRecord({ uid, username, email, passwordSalt, passwordHash, role, permissions }) {
  try {
    const rows = await db.insert(users).values({
      uid: uid || username,
      username: username.trim().toLowerCase(),
      email: email || '',
      passwordSalt: passwordSalt || null,
      passwordHash: passwordHash || null,
      role: role || 'clerk',
      active: true,
      permissionsJson: permissions ? JSON.stringify(permissions) : null,
    }).returning()
    return rows[0]
  } catch (error) {
    console.error('createUserRecord failed:', error)
    throw new Error('تعذر إنشاء حساب المستخدم في قاعدة البيانات.', { cause: error })
  }
}

export async function updateUserRecord(id, { role, active, permissions }) {
  try {
    const numericId = Number(id)
    const updateValues = {}
    if (role !== undefined) updateValues.role = role
    if (active !== undefined) updateValues.active = Boolean(active)
    if (permissions !== undefined) updateValues.permissionsJson = JSON.stringify(permissions)

    await db.update(users).set(updateValues).where(eq(users.id, numericId))
  } catch (error) {
    console.error('updateUserRecord failed:', error)
    throw new Error('تعذر تحديث بيانات المستخدم في قاعدة البيانات.', { cause: error })
  }
}

export async function deleteUserRecord(id) {
  try {
    const numericId = Number(id)
    await db.delete(users).where(eq(users.id, numericId))
  } catch (error) {
    console.error('deleteUserRecord failed:', error)
    throw new Error('تعذر حذف حساب المستخدم من قاعدة البيانات.', { cause: error })
  }
}

export async function recordAudit(userId, action, entity, entityId, details = {}) {
  try {
    await db.insert(auditLog).values({
      userId: userId ? String(userId) : null,
      action,
      entity,
      entityId: entityId ? String(entityId) : null,
      detailsJson: JSON.stringify(details),
    })
  } catch (error) {
    console.error('recordAudit failed:', error)
  }
}

export async function findOrCreateFirebaseUser({ uid, email, name }) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1)
    if (rows.length > 0) {
      const user = rows[0]
      return {
        id: String(user.id),
        uid: user.uid,
        username: user.username,
        email: user.email,
        role: user.role,
        permissions: normalizePermissions(user.permissionsJson, user.role),
        active: user.active,
      }
    }

    const allUsers = await db.select({ id: users.id }).from(users).limit(1)
    const isFirst = allUsers.length === 0
    const role = isFirst ? 'admin' : 'clerk'
    const username = (name || email?.split('@')[0] || `user_${uid.slice(0, 6)}`).slice(0, 48)

    const inserted = await db.insert(users).values({
      uid,
      email: email || '',
      username,
      role,
      active: true,
      permissionsJson: JSON.stringify(normalizePermissions(null, role)),
    }).returning()

    const newUser = inserted[0]
    await recordAudit(String(newUser.id), 'user.register_google', 'user', String(newUser.id), { role, email })

    return {
      id: String(newUser.id),
      uid: newUser.uid,
      username: newUser.username,
      email: newUser.email,
      role: newUser.role,
      permissions: normalizePermissions(newUser.permissionsJson, newUser.role),
      active: newUser.active,
    }
  } catch (error) {
    console.error('findOrCreateFirebaseUser failed:', error)
    throw new Error('تعذر تسجيل الدخول بحساب Google في قاعدة البيانات.', { cause: error })
  }
}

