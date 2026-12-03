import { randomUUID } from 'node:crypto'
import { and, desc, eq, inArray, isNull, lte, ne, notInArray, or } from 'drizzle-orm'
import { closePool, db } from '../src/db/index.ts'
import {
  auditLog,
  authSessions,
  caseRecords,
  chatAttachments,
  chatMessages,
  hearings,
  userNotificationReads,
  userNotifications,
  users,
  workspaceState,
} from '../src/db/schema.ts'
import { buildPrivateRoomKey, isSafeImageMime, sanitizeAttachmentFileName } from '../src/utils/chatLogic.js'
import { withDbRetry } from '../src/utils/dbRetry.js'

export { closePool }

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
    return await withDbRetry(async () => {
      const rows = await db.select().from(workspaceState).where(eq(workspaceState.singleton, 1)).limit(1)
      if (rows.length === 0) {
        const initialJson = JSON.stringify(defaultState)
        await db.insert(workspaceState)
          .values({
            singleton: 1,
            stateJson: initialJson,
            version: 1,
          })
          .onConflictDoNothing()
        const reloaded = await db.select().from(workspaceState).where(eq(workspaceState.singleton, 1)).limit(1)
        if (reloaded.length > 0) {
          return { state: JSON.parse(reloaded[0].stateJson), version: reloaded[0].version }
        }
        return { state: defaultState, version: 1 }
      }
      return { state: JSON.parse(rows[0].stateJson), version: rows[0].version }
    })
  } catch (error) {
    console.error('getWorkspaceState failed:', error)
    throw new Error('تعذر تحميل بيانات النظام من قاعدة البيانات السحابية.', { cause: error })
  }
}

export async function replaceWorkspaceState(state, expectedVersion, userId) {
  try {
    const now = new Date()
    const nextStateJson = JSON.stringify(state)
    const nextVersion = expectedVersion + 1

    await withDbRetry(() => db.transaction(async (tx) => {
      const updated = await tx.update(workspaceState)
        .set({
          stateJson: nextStateJson,
          version: nextVersion,
          updatedAt: now,
        })
        .where(and(eq(workspaceState.singleton, 1), eq(workspaceState.version, expectedVersion)))
        .returning({ version: workspaceState.version })

      if (updated.length === 0) {
        const error = new Error('عُدلت البيانات من جهاز آخر.')
        error.status = 409
        error.code = 'VERSION_CONFLICT'
        throw error
      }

      const validCases = Array.isArray(state.cases) ? state.cases.filter((item) => item?.id) : []
      const caseIds = validCases.map((item) => item.id)
      const caseIdSet = new Set(caseIds)

      const validSessions = Array.isArray(state.sessions)
        ? state.sessions.filter((item) => item?.id && item?.caseId && caseIdSet.has(item.caseId))
        : []
      const sessionIds = validSessions.map((item) => item.id)

      if (sessionIds.length > 0) {
        await tx.delete(hearings).where(notInArray(hearings.sessionId, sessionIds))
      } else {
        await tx.delete(hearings)
      }

      if (caseIds.length > 0) {
        await tx.delete(caseRecords).where(notInArray(caseRecords.caseId, caseIds))
      } else {
        await tx.delete(caseRecords)
      }

      for (const item of validCases) {
        await tx.insert(caseRecords)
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

      for (const item of validSessions) {
        await tx.insert(hearings)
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

      await tx.insert(auditLog).values({
        userId: userId ? String(userId) : null,
        action: 'workspace.update',
        entity: 'workspace',
        entityId: String(nextVersion),
        detailsJson: JSON.stringify({ version: nextVersion }),
      })
    }))

    return { state, version: nextVersion, updatedAt: now.toISOString() }
  } catch (error) {
    if (error.code === 'VERSION_CONFLICT') throw error
    console.error('replaceWorkspaceState failed:', error)
    throw new Error('فشل حفظ البيانات المشتركة في قاعدة البيانات.', { cause: error })
  }
}

export async function deleteCaseCascade(caseId, userId) {
  const targetId = String(caseId || '').trim()
  if (!targetId) {
    const error = new Error('رقم القضية مطلوب للحذف.')
    error.status = 400
    throw error
  }

  try {
    const now = new Date()
    let outcome = null

    await withDbRetry(() => db.transaction(async (tx) => {
      const rows = await tx.select().from(workspaceState).where(eq(workspaceState.singleton, 1)).limit(1)
      const currentRow = rows[0]
      if (!currentRow) {
        const error = new Error('بيانات مساحة العمل غير موجودة.')
        error.status = 404
        throw error
      }

      const currentState = JSON.parse(currentRow.stateJson)
      const currentCases = Array.isArray(currentState.cases) ? currentState.cases : []
      const currentSessions = Array.isArray(currentState.sessions) ? currentState.sessions : []
      const caseExistsInState = currentCases.some((item) => item?.id === targetId)

      const deletedSessions = currentSessions.filter((session) => session?.caseId === targetId)
      const nextState = {
        ...currentState,
        cases: currentCases.filter((item) => item?.id !== targetId),
        sessions: currentSessions.filter((session) => session?.caseId !== targetId),
      }

      const deletedHearingsRows = await tx.delete(hearings).where(eq(hearings.caseId, targetId)).returning({ sessionId: hearings.sessionId })
      const deletedCaseRows = await tx.delete(caseRecords).where(eq(caseRecords.caseId, targetId)).returning({ caseId: caseRecords.caseId })

      if (!caseExistsInState && deletedCaseRows.length === 0 && deletedHearingsRows.length === 0 && deletedSessions.length === 0) {
        const error = new Error('القضية غير موجودة.')
        error.status = 404
        error.code = 'NOT_FOUND'
        throw error
      }

      const nextVersion = currentRow.version + 1
      await tx.update(workspaceState)
        .set({
          stateJson: JSON.stringify(nextState),
          version: nextVersion,
          updatedAt: now,
        })
        .where(and(eq(workspaceState.singleton, 1), eq(workspaceState.version, currentRow.version)))

      await tx.insert(auditLog).values({
        userId: userId ? String(userId) : null,
        action: 'case.delete',
        entity: 'case',
        entityId: targetId,
        detailsJson: JSON.stringify({
          version: nextVersion,
          deletedSessionsCount: Math.max(deletedSessions.length, deletedHearingsRows.length),
        }),
      })

      outcome = {
        state: nextState,
        version: nextVersion,
        updatedAt: now.toISOString(),
        deletedCaseId: targetId,
        deletedSessionsCount: Math.max(deletedSessions.length, deletedHearingsRows.length),
      }
    }))

    return outcome
  } catch (error) {
    if (error.status) throw error
    console.error('deleteCaseCascade failed:', error)
    throw new Error('تعذر حذف القضية والسجلات المرتبطة بها.', { cause: error })
  }
}

export async function hasUsers() {
  try {
    const rows = await withDbRetry(() => db.select({ id: users.id }).from(users).limit(1))
    return rows.length > 0
  } catch (error) {
    console.error('hasUsers query failed:', error)
    throw new Error('تعذر التحقق من حالة قاعدة البيانات.', { cause: error })
  }
}

export async function findUserByUsername(username) {
  try {
    const rows = await withDbRetry(() => db.select().from(users).where(eq(users.username, username.trim().toLowerCase())).limit(1))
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
    const rows = await withDbRetry(() => db.select().from(users).where(eq(users.id, numericId)).limit(1))
    return rows[0] || null
  } catch (error) {
    console.error('findUserById failed:', error)
    return null
  }
}

export async function findUserByUid(uid) {
  try {
    const rows = await withDbRetry(() => db.select().from(users).where(eq(users.uid, uid)).limit(1))
    return rows[0] || null
  } catch (error) {
    console.error('findUserByUid failed:', error)
    return null
  }
}

export async function listUsers() {
  try {
    const rows = await withDbRetry(() => db.select().from(users))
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
    await db.delete(authSessions).where(eq(authSessions.userId, numericId))
    await db.delete(users).where(eq(users.id, numericId))
  } catch (error) {
    console.error('deleteUserRecord failed:', error)
    throw new Error('تعذر حذف حساب المستخدم من قاعدة البيانات.', { cause: error })
  }
}

export async function createSessionRecord(tokenHash, userId, expiresAtMs) {
  try {
    await db.insert(authSessions).values({
      tokenHash,
      userId: Number(userId),
      expiresAt: String(expiresAtMs),
    })
  } catch (error) {
    console.error('createSessionRecord failed:', error)
    throw new Error('تعذر إنشاء جلسة الدخول.', { cause: error })
  }
}

export async function findSessionRecord(tokenHash) {
  try {
    const rows = await withDbRetry(() => db.select({
      userId: users.id,
      uid: users.uid,
      username: users.username,
      role: users.role,
      active: users.active,
      permissionsJson: users.permissionsJson,
      expiresAt: authSessions.expiresAt,
    })
      .from(authSessions)
      .innerJoin(users, eq(users.id, authSessions.userId))
      .where(eq(authSessions.tokenHash, tokenHash))
      .limit(1))

    const row = rows[0]
    if (!row || !row.active) return null
    if (Number(row.expiresAt) <= Date.now()) {
      await withDbRetry(() => db.delete(authSessions).where(eq(authSessions.tokenHash, tokenHash)))
      return null
    }

    return {
      id: String(row.userId),
      uid: row.uid,
      username: row.username,
      role: row.role,
      permissions_json: row.permissionsJson,
    }
  } catch (error) {
    console.error('findSessionRecord failed:', error)
    return null
  }
}

export async function deleteSessionRecord(tokenHash) {
  try {
    await withDbRetry(() => db.delete(authSessions).where(eq(authSessions.tokenHash, tokenHash)))
  } catch (error) {
    console.error('deleteSessionRecord failed:', error)
  }
}

export async function expireOldSessionRecords() {
  try {
    await withDbRetry(() => db.delete(authSessions).where(lte(authSessions.expiresAt, String(Date.now()))))
  } catch (error) {
    console.error('expireOldSessionRecords failed:', error)
  }
}

export async function recordAudit(userId, action, entity, entityId, details = {}) {
  try {
    await withDbRetry(() => db.insert(auditLog).values({
      userId: userId ? String(userId) : null,
      action,
      entity,
      entityId: entityId ? String(entityId) : null,
      detailsJson: JSON.stringify(details),
    }))
  } catch (error) {
    console.error('recordAudit failed:', error)
  }
}

export async function listChatDirectoryUsers() {
  try {
    const rows = await withDbRetry(() => db.select({
      id: users.id,
      username: users.username,
      role: users.role,
      active: users.active,
    }).from(users).where(eq(users.active, true)))
    return rows.map((row) => ({
      id: String(row.id),
      username: row.username,
      role: row.role,
      active: row.active,
    }))
  } catch (error) {
    console.error('listChatDirectoryUsers failed:', error)
    return []
  }
}

export async function saveChatAttachment({ uploaderId, fileName, mimeType, sizeBytes, dataBase64 }) {
  const numericUploaderId = Number(uploaderId)
  if (!Number.isInteger(numericUploaderId) || numericUploaderId <= 0) {
    const error = new Error('معرّف المرسل غير صالح.')
    error.status = 400
    throw error
  }
  const safeName = sanitizeAttachmentFileName(fileName)
  const cleanMime = String(mimeType || 'application/octet-stream').toLowerCase().trim().slice(0, 120)
  const isImage = isSafeImageMime(cleanMime)
  const id = randomUUID()
  const now = new Date()

  await withDbRetry(() => db.insert(chatAttachments).values({
    id,
    messageId: null,
    uploaderId: numericUploaderId,
    fileName: safeName,
    mimeType: cleanMime || 'application/octet-stream',
    sizeBytes: Number(sizeBytes),
    isImage,
    dataBase64,
    createdAt: now,
  }))

  return {
    id,
    fileName: safeName,
    mimeType: cleanMime || 'application/octet-stream',
    sizeBytes: Number(sizeBytes),
    isImage,
  }
}

export async function getChatAttachmentForUser(attachmentId, userId) {
  const numericUserId = Number(userId)
  const rows = await withDbRetry(() => db.select().from(chatAttachments).where(eq(chatAttachments.id, String(attachmentId || ''))).limit(1))
  const attachment = rows[0]
  if (!attachment) return null

  if (attachment.uploaderId === numericUserId) return attachment
  if (!attachment.messageId) return null

  const msgRows = await withDbRetry(() => db.select().from(chatMessages).where(eq(chatMessages.id, attachment.messageId)).limit(1))
  const msg = msgRows[0]
  if (!msg) return null
  if (msg.roomType === 'public' || msg.senderId === numericUserId || msg.recipientId === numericUserId) {
    return attachment
  }
  return false
}

function serializeChatMessage(row) {
  let attachments = []
  try {
    const parsed = JSON.parse(row.attachmentsJson || '[]')
    if (Array.isArray(parsed)) attachments = parsed
  } catch {
    attachments = []
  }
  return {
    id: row.id,
    roomType: row.roomType,
    roomKey: row.roomKey,
    senderId: String(row.senderId),
    senderUsername: row.senderUsername,
    senderRole: row.senderRole,
    recipientId: row.recipientId !== null && row.recipientId !== undefined ? String(row.recipientId) : null,
    body: row.body,
    attachments,
    createdAt: row.createdAt?.toISOString?.() || new Date().toISOString(),
  }
}

export async function createChatMessage({ sender, roomType = 'public', recipientId = null, body = '', attachmentIds = [] }) {
  const normalizedRoomType = roomType === 'private' ? 'private' : 'public'
  const numericSenderId = Number(sender?.id)
  if (!Number.isInteger(numericSenderId) || numericSenderId <= 0) {
    const error = new Error('بيانات المرسل غير صالحة.')
    error.status = 401
    throw error
  }

  let numericRecipientId = null
  let roomKey = 'public'
  if (normalizedRoomType === 'private') {
    numericRecipientId = Number(recipientId)
    if (!Number.isInteger(numericRecipientId) || numericRecipientId <= 0 || numericRecipientId === numericSenderId) {
      const error = new Error('اختر مستخدماً صالحاً للدردشة الخاصة.')
      error.status = 400
      throw error
    }
    const targetUser = await findUserById(numericRecipientId)
    if (!targetUser || !targetUser.active) {
      const error = new Error('المستخدم المحدد غير متاح.')
      error.status = 404
      throw error
    }
    roomKey = buildPrivateRoomKey(numericSenderId, numericRecipientId)
  }

  const trimmedBody = String(body ?? '').trim().slice(0, 4000)
  const cleanAttachmentIds = Array.isArray(attachmentIds)
    ? [...new Set(attachmentIds.map((id) => String(id || '').trim()).filter(Boolean))].slice(0, 5)
    : []

  const id = randomUUID()
  const now = new Date()

  let attachmentsMeta = []
  await withDbRetry(() => db.transaction(async (tx) => {
    if (cleanAttachmentIds.length > 0) {
      const attRows = await tx.select({
        id: chatAttachments.id,
        fileName: chatAttachments.fileName,
        mimeType: chatAttachments.mimeType,
        sizeBytes: chatAttachments.sizeBytes,
        isImage: chatAttachments.isImage,
      })
        .from(chatAttachments)
        .where(and(
          inArray(chatAttachments.id, cleanAttachmentIds),
          eq(chatAttachments.uploaderId, numericSenderId),
          isNull(chatAttachments.messageId),
        ))

      if (attRows.length !== cleanAttachmentIds.length) {
        const error = new Error('أحد المرفقات غير صالح أو تم إرساله مسبقاً.')
        error.status = 400
        throw error
      }
      attachmentsMeta = attRows
    }

    if (!trimmedBody && attachmentsMeta.length === 0) {
      const error = new Error('اكتب رسالة أو أرفق ملفاً أو صورة قبل الإرسال.')
      error.status = 400
      throw error
    }

    await tx.insert(chatMessages).values({
      id,
      roomType: normalizedRoomType,
      roomKey,
      senderId: numericSenderId,
      senderUsername: sender.username,
      senderRole: sender.role || 'clerk',
      recipientId: numericRecipientId,
      body: trimmedBody,
      attachmentsJson: JSON.stringify(attachmentsMeta),
      createdAt: now,
    })

    if (attachmentsMeta.length > 0) {
      await tx.update(chatAttachments)
        .set({ messageId: id })
        .where(inArray(chatAttachments.id, attachmentsMeta.map((a) => a.id)))
    }
  }))

  return {
    id,
    roomType: normalizedRoomType,
    roomKey,
    senderId: String(numericSenderId),
    senderUsername: sender.username,
    senderRole: sender.role || 'clerk',
    recipientId: numericRecipientId ? String(numericRecipientId) : null,
    body: trimmedBody,
    attachments: attachmentsMeta,
    createdAt: now.toISOString(),
  }
}

export async function listChatMessages({ userId, roomType = 'public', peerId = null, limit = 80 }) {
  const numericUserId = Number(userId)
  let roomKey = 'public'
  if (roomType === 'private') {
    const numericPeerId = Number(peerId)
    if (!Number.isInteger(numericPeerId) || numericPeerId <= 0 || numericPeerId === numericUserId) {
      return []
    }
    roomKey = buildPrivateRoomKey(numericUserId, numericPeerId)
  }

  const safeLimit = Math.min(200, Math.max(10, Number(limit) || 80))
  const rows = await withDbRetry(() => db.select()
    .from(chatMessages)
    .where(eq(chatMessages.roomKey, roomKey))
    .orderBy(desc(chatMessages.createdAt))
    .limit(safeLimit))

  return rows.reverse().map(serializeChatMessage)
}

export async function createSyncedNotification({
  recipientId = null,
  senderId = null,
  senderName = 'النظام',
  category = 'workspace',
  title,
  body = '',
  caseId = null,
  chatRoomType = null,
  chatPeerId = null,
}) {
  const id = randomUUID()
  const now = new Date()
  const numericRecipientId = recipientId !== null && recipientId !== undefined ? Number(recipientId) : null
  const numericSenderId = senderId !== null && senderId !== undefined ? Number(senderId) : null
  const numericChatPeerId = chatPeerId !== null && chatPeerId !== undefined ? Number(chatPeerId) : null

  await withDbRetry(() => db.insert(userNotifications).values({
    id,
    recipientId: Number.isInteger(numericRecipientId) ? numericRecipientId : null,
    senderId: Number.isInteger(numericSenderId) ? numericSenderId : null,
    senderName: String(senderName || 'النظام').slice(0, 80),
    category: String(category || 'workspace'),
    title: String(title || '').slice(0, 180),
    body: String(body || '').slice(0, 400),
    caseId: caseId ? String(caseId) : null,
    chatRoomType: chatRoomType ? String(chatRoomType) : null,
    chatPeerId: Number.isInteger(numericChatPeerId) ? numericChatPeerId : null,
    createdAt: now,
  }))

  return {
    id,
    recipientId: Number.isInteger(numericRecipientId) ? String(numericRecipientId) : null,
    senderId: Number.isInteger(numericSenderId) ? String(numericSenderId) : null,
    senderName: String(senderName || 'النظام').slice(0, 80),
    category: String(category || 'workspace'),
    title: String(title || '').slice(0, 180),
    body: String(body || '').slice(0, 400),
    caseId: caseId ? String(caseId) : null,
    chatRoomType: chatRoomType ? String(chatRoomType) : null,
    chatPeerId: Number.isInteger(numericChatPeerId) ? String(numericChatPeerId) : null,
    read: false,
    createdAt: now.toISOString(),
  }
}

export async function listSyncedNotificationsForUser(userId, limit = 60) {
  const numericUserId = Number(userId)
  if (!Number.isInteger(numericUserId) || numericUserId <= 0) return []

  const safeLimit = Math.min(100, Math.max(10, Number(limit) || 60))
  const rows = await withDbRetry(() => db.select()
    .from(userNotifications)
    .where(and(
      or(isNull(userNotifications.recipientId), eq(userNotifications.recipientId, numericUserId)),
      or(isNull(userNotifications.senderId), ne(userNotifications.senderId, numericUserId)),
    ))
    .orderBy(desc(userNotifications.createdAt))
    .limit(safeLimit))

  if (rows.length === 0) return []
  const ids = rows.map((row) => row.id)
  const readRows = await withDbRetry(() => db.select({ notificationId: userNotificationReads.notificationId })
    .from(userNotificationReads)
    .where(and(
      eq(userNotificationReads.userId, numericUserId),
      inArray(userNotificationReads.notificationId, ids),
    )))

  const readSet = new Set(readRows.map((row) => row.notificationId))
  return rows.map((row) => ({
    id: row.id,
    recipientId: row.recipientId !== null ? String(row.recipientId) : null,
    senderId: row.senderId !== null ? String(row.senderId) : null,
    senderName: row.senderName,
    category: row.category,
    title: row.title,
    body: row.body,
    caseId: row.caseId || null,
    chatRoomType: row.chatRoomType || null,
    chatPeerId: row.chatPeerId !== null ? String(row.chatPeerId) : null,
    read: readSet.has(row.id),
    createdAt: row.createdAt?.toISOString?.() || new Date().toISOString(),
  }))
}

export async function markSyncedNotificationRead(notificationId, userId) {
  const numericUserId = Number(userId)
  const targetId = String(notificationId || '').trim()
  if (!targetId || !Number.isInteger(numericUserId) || numericUserId <= 0) return false

  const rows = await withDbRetry(() => db.select({ id: userNotifications.id })
    .from(userNotifications)
    .where(and(
      eq(userNotifications.id, targetId),
      or(isNull(userNotifications.recipientId), eq(userNotifications.recipientId, numericUserId)),
    ))
    .limit(1))

  if (rows.length === 0) return false
  await withDbRetry(() => db.insert(userNotificationReads).values({
    readKey: `${targetId}:${numericUserId}`,
    notificationId: targetId,
    userId: numericUserId,
    readAt: new Date(),
  }).onConflictDoNothing())

  return true
}

export async function markAllSyncedNotificationsRead(userId) {
  const notifications = await listSyncedNotificationsForUser(userId, 100)
  const unread = notifications.filter((item) => !item.read)
  if (unread.length === 0) return []
  const numericUserId = Number(userId)
  const now = new Date()

  await withDbRetry(() => db.insert(userNotificationReads).values(
    unread.map((item) => ({
      readKey: `${item.id}:${numericUserId}`,
      notificationId: item.id,
      userId: numericUserId,
      readAt: now,
    })),
  ).onConflictDoNothing())

  return unread.map((item) => item.id)
}

