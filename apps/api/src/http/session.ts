import { eq } from 'drizzle-orm'
import { createMiddleware } from 'hono/factory'
import { auth } from '../auth/auth'
import { db } from '../db/client'
import { memberships, type Role } from '../db/schema'

/** The signed-in user and the household every query is limited to. */
export type Member = {
  userId: string
  name: string
  email: string
  householdId: string
  role: Role
}

export type AppEnv = { Variables: { member: Member } }

export const requireMember = createMiddleware<AppEnv>(async (c, next) => {
  const result = await auth.api.getSession({ headers: c.req.raw.headers })
  if (!result) return c.json({ error: 'Sign in first.' }, 401)
  const membership = await db
    .select({ householdId: memberships.householdId, role: memberships.role })
    .from(memberships)
    .where(eq(memberships.userId, result.user.id))
    .get()
  if (!membership) return c.json({ error: 'You are not part of a household.' }, 403)
  c.set('member', { userId: result.user.id, name: result.user.name, email: result.user.email, ...membership })
  await next()
})

const ROLE_ERRORS: Record<Role, string> = {
  owner: 'Only the household owner can do this.',
  member: 'Viewers can look but not change anything.',
  viewer: '',
}

/** Allows the listed roles; the first one names who can, for the error message. */
export const requireRole = (...allowed: [Role, ...Role[]]) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (!allowed.includes(c.get('member').role)) return c.json({ error: ROLE_ERRORS[allowed.at(-1)!] || ROLE_ERRORS.owner }, 403)
    await next()
  })
