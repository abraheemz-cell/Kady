export const MAX_CHAT_ATTACHMENT_BYTES = 5 * 1024 * 1024
export const MAX_CHAT_ATTACHMENTS_PER_MESSAGE = 5
export const SAFE_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
])

export function isSafeImageMime(mimeType) {
  return SAFE_IMAGE_MIME_TYPES.has(String(mimeType || '').toLowerCase().trim())
}

export function sanitizeAttachmentFileName(name) {
  const baseName = String(name || 'ملف-مرفق').split(/[\\/]/).pop() || 'ملف-مرفق'
  const cleaned = baseName
    .replace(/\.\.+/g, '.')
    .replace(/[\u0000-\u001f\u007f:"*?<>|]+/g, '_')
    .replace(/^\.+/, '')
    .trim()
  return (cleaned || 'ملف-مرفق').slice(0, 140)
}

export function buildPrivateRoomKey(userIdA, userIdB) {
  const first = Number.parseInt(userIdA, 10)
  const second = Number.parseInt(userIdB, 10)
  if (!Number.isInteger(first) || !Number.isInteger(second) || first <= 0 || second <= 0) {
    return ''
  }
  const minId = Math.min(first, second)
  const maxId = Math.max(first, second)
  return `dm:${minId}:${maxId}`
}

export function parsePrivateRoomKey(roomKey) {
  const match = String(roomKey || '').match(/^dm:(\d+):(\d+)$/)
  if (!match) return null
  return [Number(match[1]), Number(match[2])]
}

export function resolveMessageRoomKey(message) {
  if (!message || message.roomType === 'public') return 'public'
  return buildPrivateRoomKey(message.senderId, message.recipientId)
}

export function formatFileSize(bytes) {
  const size = Number(bytes)
  if (!Number.isFinite(size) || size <= 0) return '0 ب'
  if (size < 1024) return `${Math.round(size)} ب`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} ك.ب`
  return `${(size / (1024 * 1024)).toFixed(2)} م.ب`
}

export function mergeChatMessageIdempotent(list = [], incomingMessage) {
  if (!incomingMessage || !incomingMessage.id) return Array.isArray(list) ? list : []
  const current = Array.isArray(list) ? list : []
  if (current.some((item) => item.id === incomingMessage.id)) {
    return current
  }
  return [...current, incomingMessage].sort((a, b) => (
    String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
  ))
}

export function sortPresenceUsers(users = [], onlineUserIds = [], currentUserId) {
  const onlineSet = new Set((onlineUserIds || []).map((id) => String(id)))
  const selfId = String(currentUserId ?? '')
  return (Array.isArray(users) ? users : [])
    .filter((user) => user && String(user.id) !== selfId && user.active !== false)
    .map((user) => ({
      ...user,
      id: String(user.id),
      online: onlineSet.has(String(user.id)) || Boolean(user.online),
    }))
    .sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1
      return String(a.username || '').localeCompare(String(b.username || ''), 'ar')
    })
}

export function countUnreadChatNotifications(syncedNotifications = []) {
  let publicUnread = 0
  const privateByPeerId = {}
  for (const item of Array.isArray(syncedNotifications) ? syncedNotifications : []) {
    if (!item || item.read) continue
    if (item.category === 'chat_public') {
      publicUnread += 1
    } else if (item.category === 'chat_private' && item.chatPeerId) {
      const key = String(item.chatPeerId)
      privateByPeerId[key] = (privateByPeerId[key] || 0) + 1
    }
  }
  const privateUnread = Object.values(privateByPeerId).reduce((sum, count) => sum + count, 0)
  return {
    publicUnread,
    privateUnread,
    totalChatUnread: publicUnread + privateUnread,
    privateByPeerId,
  }
}

export function summarizeWorkspaceMutation(previousState, nextState, actorName = 'مستخدم') {
  const prevCases = Array.isArray(previousState?.cases) ? previousState.cases : []
  const nextCases = Array.isArray(nextState?.cases) ? nextState.cases : []
  const prevSessions = Array.isArray(previousState?.sessions) ? previousState.sessions : []
  const nextSessions = Array.isArray(nextState?.sessions) ? nextState.sessions : []

  if (nextCases.length > prevCases.length) {
    const prevIds = new Set(prevCases.map((item) => item.id))
    const added = nextCases.find((item) => !prevIds.has(item.id))
    return {
      title: added ? `قيد قضية جديدة · ${added.id}` : 'قيد قضية جديدة',
      body: added ? `${added.subject} (بواسطة ${actorName})` : `تمت إضافة قضية جديدة بواسطة ${actorName}`,
      caseId: added?.id || null,
    }
  }

  if (nextCases.length < prevCases.length) {
    return {
      title: 'حذف قضية من السجل',
      body: `تم حذف قضية بواسطة ${actorName}`,
      caseId: null,
    }
  }

  const prevById = new Map(prevCases.map((item) => [item.id, item]))
  for (const item of nextCases) {
    const before = prevById.get(item.id)
    if (!before) continue
    if (before.fileHolder !== item.fileHolder) {
      return {
        title: `نقل حيازة ملف · ${item.id}`,
        body: `أصبح الملف لدى ${item.fileHolder} (بواسطة ${actorName})`,
        caseId: item.id,
      }
    }
    if (before.status !== item.status) {
      return {
        title: `تحديث مسار قضية · ${item.id}`,
        body: `${item.subject} ← ${item.status} (بواسطة ${actorName})`,
        caseId: item.id,
      }
    }
    if (JSON.stringify(before) !== JSON.stringify(item)) {
      return {
        title: `تحديث بيانات قضية · ${item.id}`,
        body: `${item.subject} (بواسطة ${actorName})`,
        caseId: item.id,
      }
    }
  }

  if (nextSessions.length !== prevSessions.length) {
    return {
      title: nextSessions.length > prevSessions.length ? 'جدولة جلسة جديدة' : 'تعديل جدول الجلسات',
      body: `تم تحديث جدول الجلسات بواسطة ${actorName}`,
      caseId: null,
    }
  }

  if (JSON.stringify(prevSessions) !== JSON.stringify(nextSessions)) {
    return {
      title: 'تحديث مواعيد الجلسات',
      body: `تم تعديل موعد أو حالة جلسة بواسطة ${actorName}`,
      caseId: null,
    }
  }

  return {
    title: 'تحديث إعدادات ومساحة العمل',
    body: `قام ${actorName} بتحديث بيانات النظام`,
    caseId: null,
  }
}
