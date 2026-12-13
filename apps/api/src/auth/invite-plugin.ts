import type { BetterAuthPlugin } from 'better-auth'
import { APIError, createAuthEndpoint } from 'better-auth/api'
import { setSessionCookie } from 'better-auth/cookies'
import * as z from 'zod'
import { claimInvite, completeInvite, releaseInvite } from '../households/invites'

const body = z.object({
  token: z.string().min(20).max(100),
  /** Only for a join link: who the new user is. */
  name: z.string().trim().min(1).max(80).optional(),
  email: z.email().max(254).optional(),
})

/**
 * POST /api/auth/invite/accept: the only way to get an account. A join link
 * creates the user and their membership; a recovery link signs an existing
 * member in. Either way the response sets the session cookie, so the page
 * can register a passkey straight after.
 */
export const invitePlugin = () =>
  ({
    id: 'household-invite',
    endpoints: {
      acceptInvite: createAuthEndpoint('/invite/accept', { method: 'POST', body }, async (ctx) => {
        const { token, name } = ctx.body
        const email = ctx.body.email?.toLowerCase()
        const adapter = ctx.context.internalAdapter

        const invite = await claimInvite(token)
        if (!invite) {
          throw new APIError('GONE', { message: 'This link has expired or was already used. Ask the household owner for a new one.' })
        }

        let createdUserId: string | undefined
        try {
          let user
          if (invite.forUserId) {
            user = await adapter.findUserById(invite.forUserId)
            if (!user) throw new APIError('GONE', { message: 'This person is no longer in the household.' })
          } else {
            if (!name || !email) throw new APIError('BAD_REQUEST', { message: 'Enter your name and email address.' })
            if (await adapter.findUserByEmail(email)) {
              throw new APIError('CONFLICT', { message: 'This email address already has an account. Sign in instead.' })
            }
            user = await adapter.createUser({ name, email, emailVerified: false }, { method: 'invite' })
            createdUserId = user.id
          }
          await completeInvite(invite, user.id)
          const session = await adapter.createSession(user.id)
          await setSessionCookie(ctx, { session, user })
          return ctx.json({ kind: invite.forUserId ? 'recovery' : 'join' })
        } catch (error) {
          if (createdUserId) await adapter.deleteUser(createdUserId)
          await releaseInvite(invite.id)
          throw error
        }
      }),
    },
    rateLimit: [{ pathMatcher: (path: string) => path === '/invite/accept', window: 60, max: 10 }],
  }) satisfies BetterAuthPlugin
