import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { db } from '../src/db/client'
import { invites, sessions } from '../src/db/schema'
import { accept, call, join, newHousehold, uniqueEmail } from './helpers'

const tokenOf = (url: string) => url.split('/invite/')[1]!

describe('signed out', () => {
  it('answers health and 404 without a session', async () => {
    expect((await call('/health')).status).toBe(200)
    expect((await call('/nope')).status).toBe(404)
  })

  it('refuses household data', async () => {
    expect((await call('/me')).status).toBe(401)
    expect((await call('/household')).status).toBe(401)
    expect((await call('/household/invites', { body: { role: 'member' } })).status).toBe(401)
  })

  it('has no open sign-up', async () => {
    const res = await call('/auth/sign-up/email', { body: { name: 'Eve', email: 'eve@example.nl', password: 'correct horse battery' } })
    expect(res.status).toBeGreaterThanOrEqual(400)
    expect(res.cookie).toBeUndefined()
  })

  it('sends no sign-in link to an unknown address', async () => {
    const res = await call('/auth/sign-in/magic-link', { body: { email: 'stranger@example.nl' } })
    // Same answer as for a known address, so the form can't be used to find accounts.
    expect(res.status).toBe(200)
  })
})

describe('invites', () => {
  it('lets an owner invite a member who then signs in', async () => {
    const owner = await newHousehold()
    const invite = await call('/household/invites', { body: { role: 'member' }, cookie: owner.cookie })
    expect(invite.status).toBe(201)

    const token = tokenOf(invite.json!.url)
    const preview = await call(`/invites/${token}`)
    expect(preview.json).toMatchObject({ kind: 'join', role: 'member', householdName: "Sam's household" })

    const joined = await accept(token, { name: 'Noor', email: uniqueEmail('Noor') })
    expect(joined.status).toBe(200)
    const me = await call('/me', { cookie: joined.cookie })
    expect(me.json).toMatchObject({ role: 'member', household: { id: owner.householdId } })
  })

  it('stores only a hash of the token', async () => {
    const owner = await newHousehold()
    const invite = await call('/household/invites', { body: { role: 'viewer' }, cookie: owner.cookie })
    const row = await db.select().from(invites).where(eq(invites.id, invite.json!.id)).get()
    expect(row!.tokenHash).not.toContain(tokenOf(invite.json!.url))
    expect(row!.tokenHash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('works once', async () => {
    const owner = await newHousehold()
    const token = tokenOf((await call('/household/invites', { body: { role: 'member' }, cookie: owner.cookie })).json!.url)
    expect((await accept(token, { name: 'Noor', email: uniqueEmail('Noor') })).status).toBe(200)
    const again = await accept(token, { name: 'Eve', email: uniqueEmail('Eve') })
    expect(again.status).toBe(410)
    expect(again.cookie).toBeUndefined()
    expect((await call(`/invites/${token}`)).status).toBe(410)
  })

  it('stops working when expired or revoked', async () => {
    const owner = await newHousehold()
    const expired = await call('/household/invites', { body: { role: 'member' }, cookie: owner.cookie })
    await db
      .update(invites)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(invites.id, expired.json!.id))
    expect((await accept(tokenOf(expired.json!.url), { name: 'Noor', email: uniqueEmail('Noor') })).status).toBe(410)

    const revoked = await call('/household/invites', { body: { role: 'member' }, cookie: owner.cookie })
    expect((await call(`/household/invites/${revoked.json!.id}`, { method: 'DELETE', cookie: owner.cookie })).status).toBe(204)
    expect((await accept(tokenOf(revoked.json!.url), { name: 'Noor', email: uniqueEmail('Noor') })).status).toBe(410)
  })

  it('keeps the link usable when the email is already taken', async () => {
    const owner = await newHousehold()
    const token = tokenOf((await call('/household/invites', { body: { role: 'member' }, cookie: owner.cookie })).json!.url)
    expect((await accept(token, { name: 'Sam again', email: owner.email })).status).toBe(409)
    expect((await accept(token, { name: 'Noor', email: uniqueEmail('Noor') })).status).toBe(200)
  })

  it('rejects made-up tokens', async () => {
    expect((await accept('x'.repeat(43), { name: 'Eve', email: uniqueEmail('Eve') })).status).toBe(410)
    expect((await call(`/invites/${'x'.repeat(43)}`)).status).toBe(410)
  })
})

describe('roles', () => {
  it('lets only owners manage the household', async () => {
    const owner = await newHousehold()
    const member = await join(owner.cookie, 'Noor', 'member')
    const viewer = await join(owner.cookie, 'Kim', 'viewer')

    for (const who of [member, viewer]) {
      expect((await call('/household/invites', { body: { role: 'member' }, cookie: who.cookie })).status).toBe(403)
      expect((await call(`/household/members/${owner.userId}`, { method: 'PATCH', body: { role: 'viewer' }, cookie: who.cookie })).status).toBe(403)
      expect((await call(`/household/members/${owner.userId}`, { method: 'DELETE', cookie: who.cookie })).status).toBe(403)
      expect((await call('/household', { method: 'PATCH', body: { name: 'Mine now' }, cookie: who.cookie })).status).toBe(403)
      const seen = await call('/household', { cookie: who.cookie })
      expect(seen.status).toBe(200)
      expect(seen.json!.invites).toEqual([])
    }
  })

  it('keeps at least one owner', async () => {
    const owner = await newHousehold()
    const res = await call(`/household/members/${owner.userId}`, { method: 'PATCH', body: { role: 'member' }, cookie: owner.cookie })
    expect(res.status).toBe(409)

    const second = await join(owner.cookie, 'Noor', 'owner')
    expect((await call(`/household/members/${owner.userId}`, { method: 'PATCH', body: { role: 'member' }, cookie: second.cookie })).status).toBe(204)
    expect((await call('/me', { cookie: owner.cookie })).json!.role).toBe('member')
  })

  it('signs a removed member out everywhere', async () => {
    const owner = await newHousehold()
    const member = await join(owner.cookie, 'Noor', 'member')
    expect((await call(`/household/members/${member.userId}`, { method: 'DELETE', cookie: owner.cookie })).status).toBe(204)
    expect((await call('/me', { cookie: member.cookie })).status).toBe(401)
    expect(await db.select().from(sessions).where(eq(sessions.userId, member.userId))).toEqual([])
  })
})

describe('recovery links', () => {
  it('signs an existing member in once', async () => {
    const owner = await newHousehold()
    const member = await join(owner.cookie, 'Noor', 'member')
    const link = await call(`/household/members/${member.userId}/recovery-link`, { method: 'POST', cookie: owner.cookie })
    expect(link.status).toBe(201)

    const token = tokenOf(link.json!.url)
    expect((await call(`/invites/${token}`)).json).toMatchObject({ kind: 'recovery', forName: 'Noor' })
    const signedIn = await accept(token)
    expect(signedIn.status).toBe(200)
    expect((await call('/me', { cookie: signedIn.cookie })).json!.user.id).toBe(member.userId)
    expect((await accept(token)).status).toBe(410)
  })

  it('replaces an earlier recovery link', async () => {
    const owner = await newHousehold()
    const member = await join(owner.cookie, 'Noor', 'member')
    const first = await call(`/household/members/${member.userId}/recovery-link`, { method: 'POST', cookie: owner.cookie })
    await call(`/household/members/${member.userId}/recovery-link`, { method: 'POST', cookie: owner.cookie })
    expect((await accept(tokenOf(first.json!.url))).status).toBe(410)
  })
})
