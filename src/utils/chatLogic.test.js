import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildPrivateRoomKey,
  countUnreadChatNotifications,
  formatFileSize,
  isSafeImageMime,
  mergeChatMessageIdempotent,
  parsePrivateRoomKey,
  sanitizeAttachmentFileName,
  sortPresenceUsers,
  summarizeWorkspaceMutation,
} from './chatLogic.js'

test('builds deterministic private room keys regardless of user ID order', () => {
  assert.equal(buildPrivateRoomKey(7, 2), 'dm:2:7')
  assert.equal(buildPrivateRoomKey('2', '7'), 'dm:2:7')
  assert.deepEqual(parsePrivateRoomKey('dm:2:7'), [2, 7])
  assert.equal(buildPrivateRoomKey(0, 7), '')
})

test('validates safe image MIME types, sanitizes filenames, and formats file sizes', () => {
  assert.equal(isSafeImageMime('image/png'), true)
  assert.equal(isSafeImageMime('image/jpeg'), true)
  assert.equal(isSafeImageMime('image/svg+xml'), false)
  assert.equal(isSafeImageMime('application/pdf'), false)
  assert.equal(sanitizeAttachmentFileName('../../تقرير:مهم?.pdf'), 'تقرير_مهم_.pdf')
  assert.equal(formatFileSize(512), '512 ب')
  assert.equal(formatFileSize(2048), '2.0 ك.ب')
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.00 م.ب')
})

test('merges incoming chat messages idempotently and chronologically', () => {
  const initial = [
    { id: 'm1', body: 'الأولى', createdAt: '2026-12-03T10:00:00.000Z' },
    { id: 'm2', body: 'الثانية', createdAt: '2026-12-03T10:02:00.000Z' },
  ]
  const duplicate = mergeChatMessageIdempotent(initial, { id: 'm1', body: 'الأولى', createdAt: '2026-12-03T10:00:00.000Z' })
  assert.equal(duplicate.length, 2)

  const inserted = mergeChatMessageIdempotent(initial, { id: 'm1b', body: 'بينهما', createdAt: '2026-12-03T10:01:00.000Z' })
  assert.deepEqual(inserted.map((m) => m.id), ['m1', 'm1b', 'm2'])
})

test('sorts online active peers ahead of offline peers and excludes current user', () => {
  const users = [
    { id: '1', username: 'ابراهيم', role: 'admin', active: true },
    { id: '2', username: 'خالد', role: 'clerk', active: true },
    { id: '3', username: 'أحمد', role: 'judge', active: true },
    { id: '4', username: 'موقوف', role: 'clerk', active: false },
  ]
  const sorted = sortPresenceUsers(users, ['3'], '1')
  assert.equal(sorted.length, 2)
  assert.equal(sorted[0].id, '3')
  assert.equal(sorted[0].online, true)
  assert.equal(sorted[1].id, '2')
  assert.equal(sorted[1].online, false)
})

test('counts unread public and private chat notifications per peer', () => {
  const counts = countUnreadChatNotifications([
    { id: 'n1', category: 'chat_public', read: false },
    { id: 'n2', category: 'chat_public', read: true },
    { id: 'n3', category: 'chat_private', chatPeerId: 5, read: false },
    { id: 'n4', category: 'chat_private', chatPeerId: 5, read: false },
    { id: 'n5', category: 'workspace', read: false },
  ])
  assert.equal(counts.publicUnread, 1)
  assert.equal(counts.privateUnread, 2)
  assert.equal(counts.totalChatUnread, 3)
  assert.deepEqual(counts.privateByPeerId, { '5': 2 })
})

test('summarizes workspace updates accurately for cross-user notifications', () => {
  const prev = {
    cases: [{ id: 'ق م 1/2026', subject: 'مطالبة', status: 'منظورة', fileHolder: 'أمين السر' }],
    sessions: [],
  }
  const nextMoved = {
    cases: [{ id: 'ق م 1/2026', subject: 'مطالبة', status: 'منظورة', fileHolder: 'القاضي' }],
    sessions: [],
  }
  const summary = summarizeWorkspaceMutation(prev, nextMoved, 'أحمد')
  assert.ok(summary.title.includes('نقل حيازة ملف'))
  assert.equal(summary.caseId, 'ق م 1/2026')
})
