import { sql } from 'drizzle-orm'
import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

import { users } from './auth-schema'

export * from './auth-schema'

/*
 * Households and the money in them. Users and sessions are Better Auth's
 * (auth-schema.ts). Liabilities are stored negative, so net worth is a plain sum.
 */

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID())

const createdAt = () =>
  integer('created_at', { mode: 'timestamp' })
    .notNull()
    .default(sql`(unixepoch())`)

export const roles = ['owner', 'member', 'viewer'] as const
export type Role = (typeof roles)[number]

export const households = sqliteTable('households', {
  id: id(),
  name: text('name').notNull(),
  createdAt: createdAt(),
})

/** One household per user for now; the primary key on user_id enforces it. */
export const memberships = sqliteTable(
  'memberships',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    householdId: text('household_id')
      .notNull()
      .references(() => households.id),
    role: text('role', { enum: roles }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('memberships_household_idx').on(t.householdId)],
)

/*
 * Single-use links. A join link creates a new user with the given role.
 * A recovery link (for_user_id set) signs an existing member in once, so
 * they can add a passkey after losing theirs. Only a hash of the token is stored.
 */
export const invites = sqliteTable(
  'invites',
  {
    id: id(),
    householdId: text('household_id')
      .notNull()
      .references(() => households.id),
    role: text('role', { enum: roles }).notNull(),
    forUserId: text('for_user_id').references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    /** null for the setup link printed when the app has no users yet */
    createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
    usedAt: integer('used_at', { mode: 'timestamp' }),
    usedBy: text('used_by').references(() => users.id, { onDelete: 'set null' }),
    revokedAt: integer('revoked_at', { mode: 'timestamp' }),
  },
  (t) => [index('invites_household_idx').on(t.householdId)],
)

export const accounts = sqliteTable(
  'accounts',
  {
    id: id(),
    householdId: text('household_id')
      .notNull()
      .references(() => households.id),
    /** null = shared with the whole household */
    ownerUserId: text('owner_user_id').references(() => users.id),
    name: text('name').notNull(),
    /** Bank, broker or where the value comes from, e.g. "WOZ value" */
    institution: text('institution'),
    type: text('type', { enum: ['savings', 'investments', 'property', 'car', 'mortgage'] }).notNull(),
    liquid: integer('liquid', { mode: 'boolean' }).notNull(),
    kind: text('kind', { enum: ['asset', 'liability'] }).notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    /** Last month with a balance, set when the account is closed (active false) */
    closedMonth: text('closed_month'),
    sort: integer('sort').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index('accounts_household_idx').on(t.householdId)],
)

export const balances = sqliteTable(
  'balances',
  {
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id),
    /** ISO date of the first day of the month, e.g. 2026-12-01 */
    month: text('month').notNull(),
    valueCents: integer('value_cents').notNull(),
    source: text('source', { enum: ['manual', 'import', 'price', 'schedule'] }).notNull(),
    enteredBy: text('entered_by').references(() => users.id, { onDelete: 'set null' }),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.month] }), index('balances_month_idx').on(t.month)],
)

export const returnAssumptions = sqliteTable(
  'return_assumptions',
  {
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id),
    validFrom: text('valid_from').notNull(),
    /** Annual rate as a fraction: 0.0025 = 0.25% */
    annualRate: real('annual_rate').notNull(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.validFrom] })],
)

export const buckets = sqliteTable('buckets', {
  id: id(),
  householdId: text('household_id')
    .notNull()
    .references(() => households.id),
  name: text('name').notNull(),
  /** Fixed amount, or the starting amount when monthlyAccrualCents is set */
  amountCents: integer('amount_cents').notNull().default(0),
  monthlyAccrualCents: integer('monthly_accrual_cents'),
  startMonth: text('start_month'),
})

export const oneOffMonths = sqliteTable(
  'one_off_months',
  {
    householdId: text('household_id')
      .notNull()
      .references(() => households.id),
    month: text('month').notNull(),
    note: text('note').notNull(),
  },
  (t) => [uniqueIndex('one_off_household_month').on(t.householdId, t.month)],
)

export const cashflows = sqliteTable('cashflows', {
  id: id(),
  accountId: text('account_id')
    .notNull()
    .references(() => accounts.id),
  date: text('date').notNull(),
  amountCents: integer('amount_cents').notNull(),
  kind: text('kind', { enum: ['deposit', 'withdrawal'] }).notNull(),
})

export const holdings = sqliteTable(
  'holdings',
  {
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id),
    symbol: text('symbol').notNull(),
    quantity: real('quantity').notNull(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.symbol] })],
)

/** Who changed what and when. Never holds amounts or names, only ids. */
export const auditLog = sqliteTable(
  'audit_log',
  {
    id: id(),
    householdId: text('household_id').notNull(),
    userId: text('user_id'),
    action: text('action').notNull(),
    entity: text('entity').notNull(),
    entityId: text('entity_id').notNull(),
    at: createdAt(),
  },
  (t) => [index('audit_household_idx').on(t.householdId, t.at)],
)
