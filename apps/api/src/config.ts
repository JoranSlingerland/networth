/*
 * Everything the API reads from the environment, checked once at start-up.
 * Production refuses to start without a real secret.
 */

const env = process.env
const production = env.NODE_ENV === 'production'

const publicUrl = new URL(env.PUBLIC_URL ?? 'http://localhost:5173')

const secret = env.BETTER_AUTH_SECRET ?? (production ? '' : 'dev-only-secret-not-for-production-use-0000')
if (secret.length < 32) {
  throw new Error('BETTER_AUTH_SECRET must be set to at least 32 random characters (openssl rand -base64 32)')
}

export const config = {
  production,
  /** Where people open the app, e.g. https://networth.example.nl. Passkeys are bound to its host. */
  publicUrl: publicUrl.origin,
  rpId: publicUrl.hostname,
  secureCookies: publicUrl.protocol === 'https:',
  secret,
  /** smtp(s)://user:pass@host:port. Without it, sign-in links are only printed in development. */
  smtpUrl: env.SMTP_URL || undefined,
  mailFrom: env.MAIL_FROM || `Networth <networth@${publicUrl.hostname}>`,
}
