import { app } from '../src/app'
import { db } from '../src/db/client'
import { households, type Role } from '../src/db/schema'
import { createInvite } from '../src/households/invites'

export const ORIGIN = 'http://localhost:5173'

let seq = 0
export const uniqueEmail = (name: string) => `${name.toLowerCase()}.${++seq}@example.nl`

export async function call(path: string, opts: { method?: string; body?: unknown; cookie?: string } = {}) {
  const headers: Record<string, string> = { origin: ORIGIN }
  if (opts.body !== undefined) headers['content-type'] = 'application/json'
  if (opts.cookie) headers.cookie = opts.cookie
  const res = await app.request(`/api${path}`, {
    method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  })
  const text = await res.text()
  // Tests read whatever shape each endpoint returns; the assertions are the type check.
  // oxlint-disable-next-line typescript/no-explicit-any
  const json = text ? (JSON.parse(text) as Record<string, any>) : undefined
  return { status: res.status, json, cookie: cookieFrom(res) }
}

function cookieFrom(res: Response) {
  const cookies = res.headers.getSetCookie().map((c) => c.split(';')[0]!)
  return cookies.length ? cookies.join('; ') : undefined
}

/** Accepts a join or recovery link and returns the signed-in cookie. */
export async function accept(token: string, person?: { name: string; email: string }) {
  return call('/auth/invite/accept', { body: { token, ...person } })
}

/** A household with its owner signed in. */
export async function newHousehold(ownerName = 'Sam') {
  const [household] = await db
    .insert(households)
    .values({ name: `${ownerName}'s household` })
    .returning()
  const { token } = await createInvite({ householdId: household!.id, role: 'owner', createdBy: null })
  const email = uniqueEmail(ownerName)
  const res = await accept(token, { name: ownerName, email })
  if (res.status !== 200 || !res.cookie) throw new Error(`owner sign-up failed: ${res.status} ${JSON.stringify(res.json)}`)
  const me = await call('/me', { cookie: res.cookie })
  return { householdId: household!.id, cookie: res.cookie, userId: me.json!.user.id as string, email }
}

/** Invites someone into the owner's household and signs them in. */
export async function join(ownerCookie: string, name: string, role: Role) {
  const invite = await call('/household/invites', { body: { role }, cookie: ownerCookie })
  if (invite.status !== 201) throw new Error(`invite failed: ${invite.status}`)
  const token = (invite.json!.url as string).split('/invite/')[1]!
  const res = await accept(token, { name, email: uniqueEmail(name) })
  if (!res.cookie) throw new Error(`join failed: ${res.status} ${JSON.stringify(res.json)}`)
  const me = await call('/me', { cookie: res.cookie })
  return { cookie: res.cookie, userId: me.json!.user.id as string }
}
