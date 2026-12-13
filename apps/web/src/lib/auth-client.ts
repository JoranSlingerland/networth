import { passkeyClient } from '@better-auth/passkey/client'
import { magicLinkClient } from 'better-auth/client/plugins'
import { createAuthClient } from 'better-auth/react'

export const authClient = createAuthClient({
  baseURL: window.location.origin,
  basePath: '/api/auth',
  plugins: [passkeyClient(), magicLinkClient()],
})

/** A short name for a new passkey, so the list in Settings means something. */
export function deviceName() {
  const ua = navigator.userAgent
  if (/iPhone/.test(ua)) return 'iPhone'
  if (/iPad/.test(ua)) return 'iPad'
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android phone' : 'Android tablet'
  if (/Mac OS X/.test(ua)) return 'Mac'
  if (/Windows/.test(ua)) return 'Windows PC'
  if (/Linux/.test(ua)) return 'Linux computer'
  return 'This device'
}

/** Plain-language reason a passkey prompt failed. */
export function passkeyError(error: { message?: string; code?: string } | null | undefined, action: 'sign in' | 'save') {
  if (!error) return undefined
  const text = `${error.code ?? ''} ${error.message ?? ''}`
  if (/cancel|NotAllowed|timed out|abort/i.test(text)) {
    return action === 'sign in' ? 'The passkey prompt was closed before you signed in.' : 'The passkey prompt was closed, so no passkey was saved.'
  }
  if (/PREVIOUSLY_REGISTERED|already registered/i.test(text)) return 'This device already has a passkey for your account.'
  if (/AUTHENTICATION_FAILED|PASSKEY_NOT_FOUND|not found/i.test(text))
    return "That passkey isn't registered here. Use an email link or ask the owner for a recovery link."
  return error.message || 'The passkey did not work. Try again.'
}
