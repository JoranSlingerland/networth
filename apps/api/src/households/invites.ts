import { createHash, randomBytes } from 'node:crypto'
import { and, eq, gt, isNull } from 'drizzle-orm'
import { db } from '../db/client'
import { auditLog, households, invites, memberships, users, type Role } from '../db/schema'

const DAY = 24 * 60 * 60 * 1000
export const JOIN_LINK_DAYS = 7
export const RECOVERY_LINK_HOURS = 24

const hash = (token: string) => createHash('sha256').update(token).digest('hex')

/** Creates a single-use link and returns the token. Only its hash is stored. */
export async function createInvite(opts: { householdId: string; role: Role; createdBy: string | null; forUserId?: string; validMs?: number }) {
  const token = randomBytes(32).toString('base64url')
  const validMs = opts.validMs ?? (opts.forUserId ? RECOVERY_LINK_HOURS * 60 * 60 * 1000 : JOIN_LINK_DAYS * DAY)
  const [row] = await db
    .insert(invites)
    .values({
      householdId: opts.householdId,
      role: opts.role,
      forUserId: opts.forUserId ?? null,
      tokenHash: hash(token),
      createdBy: opts.createdBy,
      expiresAt: new Date(Date.now() + validMs),
    })
    .returning({ id: invites.id, expiresAt: invites.expiresAt })
  return { token, id: row!.id, expiresAt: row!.expiresAt }
}

const usable = (tokenHash: string) =>
  and(eq(invites.tokenHash, tokenHash), isNull(invites.usedAt), isNull(invites.revokedAt), gt(invites.expiresAt, new Date()))

/** What the invite page shows before anyone signs in. Undefined when the link can't be used. */
export async function describeInvite(token: string) {
  const row = await db
    .select({
      role: invites.role,
      householdName: households.name,
      forUserId: invites.forUserId,
      forName: users.name,
      expiresAt: invites.expiresAt,
    })
    .from(invites)
    .innerJoin(households, eq(households.id, invites.householdId))
    .leftJoin(users, eq(users.id, invites.forUserId))
    .where(usable(hash(token)))
    .get()
  if (!row) return undefined
  return {
    kind: row.forUserId ? ('recovery' as const) : ('join' as const),
    role: row.role,
    householdName: row.householdName,
    forName: row.forName ?? undefined,
    expiresAt: row.expiresAt,
  }
}

/**
 * Marks the link used in one statement, so two people opening it at once
 * can't both get in. Returns the invite, or undefined if it was already used.
 */
export async function claimInvite(token: string) {
  const [row] = await db
    .update(invites)
    .set({ usedAt: new Date() })
    .where(usable(hash(token)))
    .returning()
  return row
}

/** Puts a claimed link back when creating the account failed after all. */
export async function releaseInvite(id: string) {
  await db.update(invites).set({ usedAt: null }).where(eq(invites.id, id))
}

export async function completeInvite(invite: { id: string; householdId: string; role: Role; forUserId: string | null }, userId: string) {
  await db.batch([
    db.update(invites).set({ usedBy: userId }).where(eq(invites.id, invite.id)),
    ...(invite.forUserId ? [] : [db.insert(memberships).values({ userId, householdId: invite.householdId, role: invite.role })]),
    db.insert(auditLog).values({
      householdId: invite.householdId,
      userId,
      action: invite.forUserId ? 'recovery.used' : 'invite.accepted',
      entity: 'invite',
      entityId: invite.id,
    }),
  ])
}

/**
 * With no users at all, there is nobody to send an invite. Make a household
 * and a one-day owner link, replacing any earlier unused one. Returns the
 * token, or undefined once someone has signed up.
 */
export async function ensureSetupLink() {
  const anyUser = await db.select({ id: users.id }).from(users).limit(1).get()
  if (anyUser) return undefined
  let household = await db.select({ id: households.id }).from(households).limit(1).get()
  household ??= (await db.insert(households).values({ name: 'Our household' }).returning({ id: households.id }))[0]!
  await db.delete(invites).where(and(eq(invites.householdId, household.id), isNull(invites.usedAt)))
  const { token } = await createInvite({ householdId: household.id, role: 'owner', createdBy: null, validMs: DAY })
  return token
}
