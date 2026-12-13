import { passkey } from '@better-auth/passkey'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { magicLink } from 'better-auth/plugins/magic-link'
import { config } from '../config'
import { db } from '../db/client'
import { authAccounts, passkeys, sessions, users, verifications } from '../db/schema'
import { sendMail } from '../mail'
import { invitePlugin } from './invite-plugin'

export const auth = betterAuth({
  appName: 'Networth',
  baseURL: config.publicUrl,
  basePath: '/api/auth',
  secret: config.secret,
  trustedOrigins: [config.publicUrl],
  database: drizzleAdapter(db, {
    provider: 'sqlite',
    schema: { users, sessions, authAccounts, verifications, passkeys },
  }),
  user: { modelName: 'users' },
  session: {
    modelName: 'sessions',
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
  account: { modelName: 'authAccounts' },
  verification: { modelName: 'verifications' },
  // No passwords and no open sign-up: accounts come from invites only.
  emailAndPassword: { enabled: false },
  rateLimit: { enabled: config.production, window: 60, max: 60 },
  advanced: {
    useSecureCookies: config.secureCookies,
    defaultCookieAttributes: { sameSite: 'strict', httpOnly: true },
    // nginx in the web container sets this; the API is not reachable directly.
    ipAddress: { ipAddressHeaders: ['x-real-ip'] },
    database: { generateId: () => crypto.randomUUID() },
  },
  plugins: [
    passkey({
      rpID: config.rpId,
      rpName: 'Networth',
      origin: config.publicUrl,
      schema: { passkey: { modelName: 'passkeys' } },
    }),
    magicLink({
      disableSignUp: true,
      expiresIn: 15 * 60,
      rateLimit: { window: 15 * 60, max: 3 },
      sendMagicLink: async ({ email, url }) => {
        await sendMail(
          email,
          'Your Networth sign-in link',
          `Use this link to sign in to Networth. It works once, for 15 minutes.\n\n${url}\n\nOnce you're in, add a passkey in Settings so you won't need email next time.\nIf you didn't ask for this, you can ignore this email.`,
        )
      },
    }),
    invitePlugin(),
  ],
})

export type Session = typeof auth.$Infer.Session
