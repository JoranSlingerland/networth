import { z } from "zod";
import { isMonth } from "./month";

export const accountType = z.enum(["savings", "investments", "property", "car", "mortgage"]);
export const accountKind = z.enum(["asset", "liability"]);
export const balanceSource = z.enum(["manual", "import", "price", "schedule"]);
export const role = z.enum(["owner", "member", "viewer"]);

export const monthSchema = z.string().refine(isMonth, "Expected the first day of a month, e.g. 2026-12-01");

export const accountInput = z.object({
  name: z.string().min(1).max(100),
  type: accountType,
  liquid: z.boolean(),
  kind: accountKind,
  /** null = shared with the household */
  ownerUserId: z.string().nullable(),
});
export type AccountInput = z.infer<typeof accountInput>;

export const balanceInput = z.object({
  accountId: z.string(),
  month: monthSchema,
  /** Liabilities are negative, so net worth is a plain sum. */
  valueCents: z.number().int(),
  note: z.string().max(500).optional(),
});
export type BalanceInput = z.infer<typeof balanceInput>;

/** One monthly entry: every active account's balance for one month. */
export const monthlyEntryInput = z.object({
  month: monthSchema,
  balances: z.array(balanceInput.omit({ month: true })),
});
export type MonthlyEntryInput = z.infer<typeof monthlyEntryInput>;
