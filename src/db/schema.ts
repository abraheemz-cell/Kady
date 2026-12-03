import { boolean, integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core'

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().default(''),
  username: text('username').notNull().default(''),
  passwordSalt: text('password_salt'),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('clerk'),
  active: boolean('active').notNull().default(true),
  permissionsJson: text('permissions_json'),
  createdAt: timestamp('created_at').defaultNow(),
})

export const workspaceState = pgTable('workspace_state', {
  singleton: integer('singleton').primaryKey(),
  stateJson: text('state_json').notNull(),
  version: integer('version').notNull().default(1),
  updatedAt: timestamp('updated_at').defaultNow(),
})

export const caseRecords = pgTable('case_records', {
  caseId: text('case_id').primaryKey(),
  subject: text('subject').notNull().default(''),
  court: text('court').notNull().default(''),
  caseType: text('case_type').notNull().default(''),
  status: text('status').notNull().default('مقيدة'),
  fileHolder: text('file_holder').notNull().default('أمين السر'),
  nextSession: text('next_session'),
  dataJson: text('data_json').notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
})

export const hearings = pgTable('hearings', {
  sessionId: text('session_id').primaryKey(),
  caseId: text('case_id').notNull().references(() => caseRecords.caseId, { onDelete: 'cascade' }),
  sessionDate: text('session_date').notNull(),
  sessionTime: text('session_time').notNull().default('09:00'),
  status: text('status').notNull().default('قادمة'),
  dataJson: text('data_json').notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
})

export const auditLog = pgTable('audit_log', {
  id: serial('id').primaryKey(),
  userId: text('user_id'),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  entityId: text('entity_id'),
  detailsJson: text('details_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow(),
})

export const authSessions = pgTable('auth_sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: integer('user_id').notNull(),
  expiresAt: text('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
})

export const chatMessages = pgTable('chat_messages', {
  id: text('id').primaryKey(),
  roomType: text('room_type').notNull().default('public'),
  roomKey: text('room_key').notNull(),
  senderId: integer('sender_id').notNull(),
  senderUsername: text('sender_username').notNull(),
  senderRole: text('sender_role').notNull().default('clerk'),
  recipientId: integer('recipient_id'),
  body: text('body').notNull().default(''),
  attachmentsJson: text('attachments_json').notNull().default('[]'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

export const chatAttachments = pgTable('chat_attachments', {
  id: text('id').primaryKey(),
  messageId: text('message_id').references(() => chatMessages.id, { onDelete: 'cascade' }),
  uploaderId: integer('uploader_id').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  isImage: boolean('is_image').notNull().default(false),
  dataBase64: text('data_base64').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

export const userNotifications = pgTable('user_notifications', {
  id: text('id').primaryKey(),
  recipientId: integer('recipient_id'),
  senderId: integer('sender_id'),
  senderName: text('sender_name').notNull().default('النظام'),
  category: text('category').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull().default(''),
  caseId: text('case_id'),
  chatRoomType: text('chat_room_type'),
  chatPeerId: integer('chat_peer_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

export const userNotificationReads = pgTable('user_notification_reads', {
  readKey: text('read_key').primaryKey(),
  notificationId: text('notification_id').notNull().references(() => userNotifications.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull(),
  readAt: timestamp('read_at').defaultNow().notNull(),
})


