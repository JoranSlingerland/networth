import { and, count, desc, eq, gt, isNotNull, isNull, or } from 'drizzle-orm'
import { config } from '../config'
import { db } from '../db/client'
import { accounts, auditLog, households, invites, memberships, passkeys, users, type Role } from '../db/schema'
import { createInvite } from '../households/invites'
import type { Member } from '../http/session'

/*
 * All household data access goes through here. Every query takes the
 * household from the signed-in member, never from the request, so a
 * request can't reach into another household by guessing an id.
 */

export class NotFound extends Error {}
export class Conflict extends Error {}
/** Input that passes the schema but breaks a rule, e.g. a positive mortgage balance. */
export class Invalid extends Error {}

/** Accounts a member may see: shared ones in their household, and their own personal ones. */
export const visibleAccounts = (member: Pick<Member, 'householdId' | 'userId'>) =>
  and(eq(accounts.householdId, member.householdId), or(isNull(accounts.ownerUserId), eq(accounts.ownerUserId, member.userId)))

const inviteUrl = (token: string) => `${config.publicUrl}/invite/${token}`

export function householdData(member: Member) {
  const { householdId } = member

  const audit = (action: string, entity: string, entityId: string) =>
    db.insert(auditLog).values({ householdId, userId: member.userId, action, entity, entityId })

  async function memberOf(userId: string) {
    const row = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.householdId, householdId), eq(memberships.userId, userId)))
      .get()
    if (!row) throw new NotFound('This person is not in your household.')
    return row
  }

  async function ownerCount() {
    const row = await db
      .select({ n: count() })
      .from(memberships)
      .where(and(eq(memberships.householdId, householdId), eq(memberships.role, 'owner')))
      .get()
    return row?.n ?? 0
  }

  return {
    visibleAccounts: () => visibleAccounts(member),

    async household() {
      const row = await db.select({ id: households.id, name: households.name }).from(households).where(eq(households.id, householdId)).get()
      if (!row) throw new NotFound('Household not found.')
      return row
    },

    async rename(name: string) {
      await db.batch([db.update(households).set({ name }).where(eq(households.id, householdId)), audit('household.renamed', 'household', householdId)])
    },

    async members() {
      const rows = await db
        .select({
          userId: users.id,
          name: users.name,
          email: users.email,
          role: memberships.role,
          joinedAt: memberships.createdAt,
          passkeys: count(passkeys.id),
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .leftJoin(passkeys, eq(passkeys.userId, users.id))
        .where(eq(memberships.householdId, householdId))
        .groupBy(users.id)
        .orderBy(memberships.createdAt)
      return rows.map((r) => ({ ...r, isYou: r.userId === member.userId }))
    },

    async setRole(userId: string, role: Role) {
      const current = await memberOf(userId)
      if (current.role === role) return
      if (current.role === 'owner' && (await ownerCount()) === 1) {
        throw new Conflict('A household needs at least one owner. Make someone else owner first.')
      }
      await db.batch([
        db
          .update(memberships)
          .set({ role })
          .where(and(eq(memberships.householdId, householdId), eq(memberships.userId, userId))),
        audit(`member.role.${role}`, 'user', userId),
      ])
    },

    /** Deletes the user with their passkeys and sessions, so they are signed out everywhere. */
    async removeMember(userId: string) {
      const current = await memberOf(userId)
      if (userId === member.userId) throw new Conflict("You can't remove yourself.")
      if (current.role === 'owner' && (await ownerCount()) === 1) throw new Conflict('A household needs at least one owner.')
      const personal = await db.select({ n: count() }).from(accounts).where(eq(accounts.ownerUserId, userId)).get()
      if (personal?.n) {
        throw new Conflict('This person still has personal accounts. Make those shared or close them first.')
      }
      await db.batch([
        db.delete(invites).where(eq(invites.forUserId, userId)),
        db.delete(memberships).where(and(eq(memberships.householdId, householdId), eq(memberships.userId, userId))),
        db.delete(users).where(eq(users.id, userId)),
        audit('member.removed', 'user', userId),
      ])
    },

    /** Pending links, plus the last few used, revoked or expired ones for context. */
    async invites() {
      const now = new Date()
      const rows = await db
        .select({
          id: invites.id,
          role: invites.role,
          forUserId: invites.forUserId,
          createdAt: invites.createdAt,
          expiresAt: invites.expiresAt,
          usedAt: invites.usedAt,
          revokedAt: invites.revokedAt,
          usedByName: users.name,
        })
        .from(invites)
        .leftJoin(users, eq(users.id, invites.usedBy))
        .where(and(eq(invites.householdId, householdId), isNotNull(invites.createdBy)))
        .orderBy(desc(invites.createdAt))
        .limit(20)
      return rows.map((r) => ({
        ...r,
        status: r.revokedAt ? ('revoked' as const) : r.usedAt ? ('used' as const) : r.expiresAt <= now ? ('expired' as const) : ('pending' as const),
      }))
    },

    async createJoinLink(role: Exclude<Role, 'owner'> | 'owner') {
      const link = await createInvite({ householdId, role, createdBy: member.userId })
      await audit('invite.created', 'invite', link.id)
      return { id: link.id, url: inviteUrl(link.token), expiresAt: link.expiresAt }
    },

    async createRecoveryLink(userId: string) {
      const target = await memberOf(userId)
      if (userId === member.userId) throw new Conflict('Use a sign-in link by email for your own account.')
      // Only one recovery link per person at a time.
      await db
        .update(invites)
        .set({ revokedAt: new Date() })
        .where(and(eq(invites.forUserId, userId), isNull(invites.usedAt), isNull(invites.revokedAt), gt(invites.expiresAt, new Date())))
      const link = await createInvite({ householdId, role: target.role, createdBy: member.userId, forUserId: userId })
      await audit('recovery.created', 'user', userId)
      return { id: link.id, url: inviteUrl(link.token), expiresAt: link.expiresAt }
    },

    async revokeInvite(id: string) {
      const [row] = await db
        .update(invites)
        .set({ revokedAt: new Date() })
        .where(and(eq(invites.id, id), eq(invites.householdId, householdId), isNull(invites.usedAt), isNull(invites.revokedAt)))
        .returning({ id: invites.id })
      if (!row) throw new NotFound('This link is already used, revoked or gone.')
      await audit('invite.revoked', 'invite', id)
    },
  }
}
