import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import * as z from 'zod'
import { householdData } from '../data/household'
import { roles } from '../db/schema'
import { requireMember, requireRole, type AppEnv } from '../http/session'

const userIdParam = zValidator('param', z.object({ userId: z.uuid() }))

export const householdRoutes = new Hono<AppEnv>()
  .use('/me', requireMember)
  .use('/household', requireMember)
  .use('/household/*', requireMember)

  .get('/me', async (c) => {
    const member = c.get('member')
    const household = await householdData(member).household()
    return c.json({
      user: { id: member.userId, name: member.name, email: member.email },
      household,
      role: member.role,
    })
  })

  .get('/household', async (c) => {
    const data = householdData(c.get('member'))
    const owner = c.get('member').role === 'owner'
    const [household, members, invites] = await Promise.all([data.household(), data.members(), owner ? data.invites() : []])
    return c.json({ household, members, invites })
  })

  .patch('/household', requireRole('owner'), zValidator('json', z.object({ name: z.string().trim().min(1).max(80) })), async (c) => {
    await householdData(c.get('member')).rename(c.req.valid('json').name)
    return c.body(null, 204)
  })

  .patch('/household/members/:userId', requireRole('owner'), userIdParam, zValidator('json', z.object({ role: z.enum(roles) })), async (c) => {
    await householdData(c.get('member')).setRole(c.req.valid('param').userId, c.req.valid('json').role)
    return c.body(null, 204)
  })

  .delete('/household/members/:userId', requireRole('owner'), userIdParam, async (c) => {
    await householdData(c.get('member')).removeMember(c.req.valid('param').userId)
    return c.body(null, 204)
  })

  .post('/household/members/:userId/recovery-link', requireRole('owner'), userIdParam, async (c) => {
    return c.json(await householdData(c.get('member')).createRecoveryLink(c.req.valid('param').userId), 201)
  })

  .post('/household/invites', requireRole('owner'), zValidator('json', z.object({ role: z.enum(roles) })), async (c) => {
    return c.json(await householdData(c.get('member')).createJoinLink(c.req.valid('json').role), 201)
  })

  .delete('/household/invites/:id', requireRole('owner'), zValidator('param', z.object({ id: z.uuid() })), async (c) => {
    await householdData(c.get('member')).revokeInvite(c.req.valid('param').id)
    return c.body(null, 204)
  })
