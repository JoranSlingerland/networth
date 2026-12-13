export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

/** JSON calls to our own API. Errors carry the server's message, which is written for people. */
export async function api<T = void>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
    headers: opts.body === undefined ? undefined : { 'content-type': 'application/json' },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    credentials: 'same-origin',
  })
  if (res.status === 204) return undefined as T
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string }
  if (!res.ok) {
    const fallback = res.status >= 500 ? 'The server had a problem. Try again in a moment.' : 'That did not work.'
    throw new ApiError(res.status, data.error ?? data.message ?? fallback)
  }
  return data as T
}

export type Role = 'owner' | 'member' | 'viewer'

export type Me = {
  user: { id: string; name: string; email: string }
  household: { id: string; name: string }
  role: Role
}

export type HouseholdData = {
  household: { id: string; name: string }
  members: { userId: string; name: string; email: string; role: Role; passkeys: number; joinedAt: string; isYou: boolean }[]
  invites: {
    id: string
    role: Role
    forUserId: string | null
    createdAt: string
    expiresAt: string
    usedByName: string | null
    status: 'pending' | 'used' | 'expired' | 'revoked'
  }[]
}

export type InvitePreview = {
  kind: 'join' | 'recovery'
  role: Role
  householdName: string
  forName?: string
  expiresAt: string
}

export type NewLink = { id: string; url: string; expiresAt: string }
