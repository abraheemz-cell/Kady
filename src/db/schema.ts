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
  caseId: text('case_id').notNull(),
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
