import { eq } from 'drizzle-orm'
import { db } from '../db/client'
import { auditLog, memberships, users } from '../db/schema'
import { createInvite } from './invites'

/**
 * A one-time sign-in link for a member, made on the server itself. This is
 * the way back in for an owner who lost every passkey, since nobody else
 * can make a recovery link for them.
 */
export async function serverRecoveryLink(email: string) {
  const row = await db
    .select({ userId: users.id, householdId: memberships.householdId, role: memberships.role })
    .from(users)
    .innerJoin(memberships, eq(memberships.userId, users.id))
    .where(eq(users.email, email.trim().toLowerCase()))
    .get()
  if (!row) return undefined
  const link = await createInvite({ householdId: row.householdId, role: row.role, createdBy: null, forUserId: row.userId })
  await db.insert(auditLog).values({ householdId: row.householdId, userId: null, action: 'recovery.created.server', entity: 'user', entityId: row.userId })
  return link
}
