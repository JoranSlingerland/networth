import { sql } from "drizzle-orm";
import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/*
 * Domain tables. users, sessions, households (organizations) and memberships
 * are owned by Better Auth and get added when auth lands (phase 1).
 * Liabilities are stored negative, so net worth is a plain sum.
 */

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const createdAt = () =>
  integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`);

export const accounts = sqliteTable(
  "accounts",
  {
    id: id(),
    householdId: text("household_id").notNull(),
    /** null = shared with the whole household */
    ownerUserId: text("owner_user_id"),
    name: text("name").notNull(),
    type: text("type", { enum: ["savings", "investments", "property", "car", "mortgage"] }).notNull(),
    liquid: integer("liquid", { mode: "boolean" }).notNull(),
    kind: text("kind", { enum: ["asset", "liability"] }).notNull(),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    sort: integer("sort").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("accounts_household_idx").on(t.householdId)],
);

export const balances = sqliteTable(
  "balances",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    /** ISO date of the first day of the month, e.g. 2026-12-01 */
    month: text("month").notNull(),
    valueCents: integer("value_cents").notNull(),
    source: text("source", { enum: ["manual", "import", "price", "schedule"] }).notNull(),
    enteredBy: text("entered_by"),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.month] }), index("balances_month_idx").on(t.month)],
);

export const returnAssumptions = sqliteTable(
  "return_assumptions",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    validFrom: text("valid_from").notNull(),
    /** Annual rate as a fraction: 0.0025 = 0.25% */
    annualRate: real("annual_rate").notNull(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.validFrom] })],
);

export const buckets = sqliteTable("buckets", {
  id: id(),
  householdId: text("household_id").notNull(),
  name: text("name").notNull(),
  /** Fixed amount, or the starting amount when monthlyAccrualCents is set */
  amountCents: integer("amount_cents").notNull().default(0),
  monthlyAccrualCents: integer("monthly_accrual_cents"),
  startMonth: text("start_month"),
});

export const oneOffMonths = sqliteTable(
  "one_off_months",
  {
    householdId: text("household_id").notNull(),
    month: text("month").notNull(),
    note: text("note").notNull(),
  },
  (t) => [uniqueIndex("one_off_household_month").on(t.householdId, t.month)],
);

export const cashflows = sqliteTable("cashflows", {
  id: id(),
  accountId: text("account_id")
    .notNull()
    .references(() => accounts.id),
  date: text("date").notNull(),
  amountCents: integer("amount_cents").notNull(),
  kind: text("kind", { enum: ["deposit", "withdrawal"] }).notNull(),
});

export const holdings = sqliteTable(
  "holdings",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    symbol: text("symbol").notNull(),
    quantity: real("quantity").notNull(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.symbol] })],
);

export const auditLog = sqliteTable("audit_log", {
  id: id(),
  householdId: text("household_id").notNull(),
  userId: text("user_id"),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id").notNull(),
  at: createdAt(),
});
