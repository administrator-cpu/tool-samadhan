import { pgTable, bigint, varchar, text, boolean, timestamp, pgEnum, jsonb, serial, index, unique, uuid, pgSequence, integer, primaryKey } from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';

// Enums
export const userRoleEnum = pgEnum('user_role', ['USER', 'END_USER', 'SUPPORT_AGENT', 'ADMIN', 'SALES', 'GUEST']);
export const ticketStatusEnum = pgEnum('ticket_status', ['OPEN', 'IN_PROGRESS', 'ESCALATED', 'RESOLVED', 'CLOSED']);

// Sequences
export const employeeNumberSeq = pgSequence('employee_number_seq', { startWith: 10001 });
export const customerNumberSeq = pgSequence('customer_number_seq', { startWith: 10001 });
export const ticketNumberSeq = pgSequence('ticket_number_seq', { startWith: 10001 });

// Users Table
export const users = pgTable('users', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  name: varchar('name', { length: 255 }).notNull(),
  email: varchar('email', { length: 255 }).unique(),
  phone: varchar('phone', { length: 15 }),
  password: text('password'),
  role: userRoleEnum('role').default('USER').notNull(),
  must_change_password: boolean('must_change_password').default(true).notNull(),
  profile_image: text('profile_image'),
  is_active: boolean('is_active').default(true).notNull(),
  translated_names: jsonb('translated_names').default({}).notNull(),
  ringback_tune: varchar('ringback_tune', { length: 32 }),
  created_at: timestamp('created_at', { withTimezone: true }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updated_at: timestamp('updated_at', { withTimezone: true }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => ({
  roleIdx: index('idx_users_role').on(table.role),
  phoneIdx: index('idx_users_phone').on(table.phone),
}));

// Employees Table
export const employees = pgTable('employees', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  user_id: bigint('user_id', { mode: 'number' }).notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  employee_id: varchar('employee_id', { length: 20 }).default(sql`('EMP-' || nextval('employee_number_seq'))`).notNull().unique(),
  joined_at: timestamp('joined_at', { withTimezone: true }).default(sql`CURRENT_TIMESTAMP`).notNull(),
});

// Customers Table
export const customers = pgTable('customers', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  user_id: bigint('user_id', { mode: 'number' }).notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  customer_id: varchar('customer_id', { length: 20 }).default(sql`('CUST-' || nextval('customer_number_seq'))`).notNull().unique(),
  joined_at: timestamp('joined_at', { withTimezone: true }).default(sql`CURRENT_TIMESTAMP`).notNull(),
});

// End-User Profiles Table (BharatRadius subscriber copy stored in Samadhan)
export const endUserProfiles = pgTable('end_user_profiles', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  user_id: bigint('user_id', { mode: 'number' }).notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  subscriber_id: varchar('subscriber_id', { length: 128 }).notNull().unique(),
  tenant_id: varchar('tenant_id', { length: 128 }),
  customer_number: varchar('customer_number', { length: 100 }),
  pppoe_username: varchar('pppoe_username', { length: 128 }),
  alternate_phone: varchar('alternate_phone', { length: 20 }),
  address: text('address'),
  pop_area: varchar('pop_area', { length: 255 }),
  latitude: varchar('latitude', { length: 32 }),
  longitude: varchar('longitude', { length: 32 }),
  plan_name: varchar('plan_name', { length: 255 }),
  plan_expiry: timestamp('plan_expiry', { withTimezone: true }),
  account_status: varchar('account_status', { length: 64 }),
  billing_type: varchar('billing_type', { length: 64 }),
  reseller_id: varchar('reseller_id', { length: 128 }),
  reseller_name: varchar('reseller_name', { length: 255 }),
  nas_name: varchar('nas_name', { length: 255 }),
  static_ip: varchar('static_ip', { length: 64 }),
  mac_binding: varchar('mac_binding', { length: 64 }),
  kyc_status: varchar('kyc_status', { length: 64 }),
  masked_aadhaar: varchar('masked_aadhaar', { length: 32 }),
  masked_pan: varchar('masked_pan', { length: 32 }),
  subscriber_created_at: timestamp('subscriber_created_at', { withTimezone: true }),
  last_synced_at: timestamp('last_synced_at', { withTimezone: true }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updated_at: timestamp('updated_at', { withTimezone: true }).default(sql`CURRENT_TIMESTAMP`).notNull(),
});

// Sessions Table
export const sessions = pgTable('sessions', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  user_id: bigint('user_id', { mode: 'number' }).notNull().references(() => users.id, { onDelete: 'cascade' }),
  token_hash: text('token_hash').notNull().unique(),
  jti: uuid('jti').notNull().unique(),
  user_agent: text('user_agent'),
  ip_address: text('ip_address'),
  assurance: varchar('assurance', { length: 16 }).default('standard').notNull(),
  expires_at: timestamp('expires_at', { withTimezone: true }).notNull(),
  revoked: boolean('revoked').default(false).notNull(),
  revoked_at: timestamp('revoked_at', { withTimezone: true }),
  last_used_at: timestamp('last_used_at', { withTimezone: true }),
  created_at: timestamp('created_at', { withTimezone: true }).default(sql`CURRENT_TIMESTAMP`).notNull(),
});

// Push Tokens Table
export const pushTokens = pgTable('push_tokens', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  user_id: bigint('user_id', { mode: 'number' }).notNull().references(() => users.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  platform: varchar('platform', { length: 50 }),
  created_at: timestamp('created_at', { withTimezone: true }).default(sql`CURRENT_TIMESTAMP`).notNull(),
});

// Password Reset OTPs
export const passwordResetOtps = pgTable('password_reset_otps', {
  id: serial('id').primaryKey(),
  user_id: bigint('user_id', { mode: 'number' }).notNull().references(() => users.id, { onDelete: 'cascade' }),
  otp_code: varchar('otp_code', { length: 6 }).notNull(),
  expires_at: timestamp('expires_at', { withTimezone: true }).notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  userCreatedIdx: index('idx_password_reset_user_created').on(table.user_id, table.created_at.desc())
}));

// Issue Categories
export const issueCategories = pgTable('issue_categories', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  code: varchar('code', { length: 100 }).notNull().unique(),
  name: varchar('name', { length: 255 }).notNull().unique(),
  is_active: boolean('is_active').default(true).notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updated_at: timestamp('updated_at', { withTimezone: true }).default(sql`CURRENT_TIMESTAMP`).notNull(),
});

// Employee Issue Categories
export const employeeIssueCategories = pgTable('employee_issue_categories', {
  employee_id: bigint('employee_id', { mode: 'number' }).notNull().references(() => employees.id, { onDelete: 'cascade' }),
  issue_category_id: bigint('issue_category_id', { mode: 'number' }).notNull().references(() => issueCategories.id, { onDelete: 'cascade' }),
  created_at: timestamp('created_at', { withTimezone: true }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => ({
    pk: primaryKey({
      columns: [table.employee_id, table.issue_category_id],
    }),
}));

// Tickets
export const tickets = pgTable('tickets', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  ticket_no: varchar('ticket_no', { length: 20 }).default(sql`('TCK-' || nextval('ticket_number_seq'))`).notNull().unique(),
  status: ticketStatusEnum('status').default('OPEN').notNull(),
  customer_id: bigint('customer_id', { mode: 'number' }).notNull().references(() => customers.id, { onDelete: 'cascade' }),
  created_by_user_id: bigint('created_by_user_id', { mode: 'number' }).references(() => users.id, { onDelete: 'set null' }),
  current_assigned_employee_id: bigint('current_assigned_employee_id', { mode: 'number' }).references(() => employees.id, { onDelete: 'set null' }),
  primary_issue_category_id: bigint('primary_issue_category_id', { mode: 'number' }).references(() => issueCategories.id, { onDelete: 'set null' }),
  circuit_description: text('circuit_description'),
  rca: text('rca'),
  rca_images: jsonb('rca_images').default([]),
  problem_side: varchar('problem_side', { length: 100 }),
  telco_sr_number: varchar('telco_sr_number', { length: 100 }),
  rating: integer('rating'),
  rating_feedback: text('rating_feedback'),
  alternate_email: text("alternate_email"),
  contact_phone: varchar('contact_phone', { length: 20 }),
  allow_customer_reply: boolean('allow_customer_reply').default(false).notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  updated_at: timestamp('updated_at', { withTimezone: true }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  resolved_at: timestamp('resolved_at', { withTimezone: true }),
  closed_at: timestamp('closed_at', { withTimezone: true }),
}, (table) => ({
  customerIdIdx: index('idx_tickets_customer_id').on(table.customer_id),
  createdByIdx: index('idx_tickets_created_by').on(table.created_by_user_id),
  assignedStatusIdx: index('idx_tickets_assigned_status').on(table.current_assigned_employee_id, table.status),
  statusDatesIdx: index('idx_tickets_status_dates').on(table.status, table.updated_at, table.created_at),
  // Performance Indexes for Cursor Pagination
  cursorIdx: index('idx_tickets_cursor').on(table.created_at.desc(), table.id.desc()),
  customerStatusIdx: index('idx_tickets_customer_status').on(table.customer_id, table.status),
  // Production createTicket performance indexes (partial / functional)
  activeCircuitUpperIdx: index('idx_tickets_active_circuit_upper')
    .on(sql`UPPER(TRIM(${table.circuit_description}))`)
    .where(sql`${table.status} IN ('OPEN', 'IN_PROGRESS', 'ESCALATED', 'RESOLVED') AND ${table.circuit_description} IS NOT NULL AND TRIM(${table.circuit_description}) <> ''`),
  activeAssignedEmpIdx: index('idx_tickets_active_assigned_emp')
    .on(table.current_assigned_employee_id)
    .where(sql`${table.status} IN ('OPEN', 'IN_PROGRESS', 'ESCALATED') AND ${table.current_assigned_employee_id} IS NOT NULL`),
  custCatRecentAssignedIdx: index('idx_tickets_cust_cat_created')
    .on(table.customer_id, table.primary_issue_category_id, table.created_at.desc())
    .where(sql`${table.current_assigned_employee_id} IS NOT NULL`),
}));

// Ticket Events
export const ticketEvents = pgTable('ticket_events', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  ticket_id: bigint('ticket_id', { mode: 'number' }).notNull().references(() => tickets.id, { onDelete: 'cascade' }),
  actor_user_id: bigint('actor_user_id', { mode: 'number' }),
  event_type: varchar('event_type', { length: 255 }).notNull(),
  message: text('message'),
  metadata: jsonb('metadata').default({}).notNull(),
  translations: jsonb('translations').default({}).notNull(),
  visible_to_customer: boolean('visible_to_customer').default(true).notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => ({
  ticketCreatedIdx: index('idx_ticket_events_ticket_created').on(table.ticket_id, table.created_at)
}));

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  employee: one(employees, { fields: [users.id], references: [employees.user_id] }),
  customer: one(customers, { fields: [users.id], references: [customers.user_id] }),
  endUserProfile: one(endUserProfiles, { fields: [users.id], references: [endUserProfiles.user_id] }),
  sessions: many(sessions),
  pushTokens: many(pushTokens),
  ticketsCreated: many(tickets, { relationName: 'createdBy' })
}));

export const endUserProfilesRelations = relations(endUserProfiles, ({ one }) => ({
  user: one(users, { fields: [endUserProfiles.user_id], references: [users.id] }),
}));

export const employeesRelations = relations(employees, ({ one, many }) => ({
  user: one(users, { fields: [employees.user_id], references: [users.id] }),
  ticketsAssigned: many(tickets, { relationName: 'assignedTo' }),
  categories: many(employeeIssueCategories)
}));

export const customersRelations = relations(customers, ({ one, many }) => ({
  user: one(users, { fields: [customers.user_id], references: [users.id] }),
  tickets: many(tickets)
}));

export const issueCategoriesRelations = relations(issueCategories, ({ many }) => ({
  employees: many(employeeIssueCategories),
  tickets: many(tickets)
}));

export const ticketsRelations = relations(tickets, ({ one, many }) => ({
  customer: one(customers, { fields: [tickets.customer_id], references: [customers.id] }),
  createdBy: one(users, { fields: [tickets.created_by_user_id], references: [users.id], relationName: 'createdBy' }),
  assignedEmployee: one(employees, { fields: [tickets.current_assigned_employee_id], references: [employees.id], relationName: 'assignedTo' }),
  category: one(issueCategories, { fields: [tickets.primary_issue_category_id], references: [issueCategories.id] }),
  events: many(ticketEvents)
}));

export const ticketEventsRelations = relations(ticketEvents, ({ one }) => ({
  ticket: one(tickets, { fields: [ticketEvents.ticket_id], references: [tickets.id] }),
  actor: one(users, { fields: [ticketEvents.actor_user_id], references: [users.id] })
}));

// Automated Email Logs
export const automatedEmailLogs = pgTable('automated_email_logs', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  ticket_id: bigint('ticket_id', { mode: 'number' }).notNull().references(() => tickets.id, { onDelete: 'cascade' }),
  email_type: varchar('email_type', { length: 50 }).notNull(),
  sent_at: timestamp('sent_at', { withTimezone: true }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => ({
  ticketTypeIdx: index('idx_automated_email_logs_ticket_type').on(table.ticket_id, table.email_type)
}));
