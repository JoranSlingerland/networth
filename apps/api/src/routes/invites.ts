import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import * as z from 'zod'
import { describeInvite } from '../households/invites'

/** Public: what an invite link is for, shown before the person has an account. */
export const inviteRoutes = new Hono().get('/invites/:token', zValidator('param', z.object({ token: z.string().min(20).max(100) })), async (c) => {
  const invite = await describeInvite(c.req.valid('param').token)
  if (!invite) return c.json({ error: 'This link has expired or was already used. Ask the household owner for a new one.' }, 410)
  return c.json(invite)
})
