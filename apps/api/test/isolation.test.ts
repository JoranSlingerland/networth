import { and } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { householdData } from '../src/data/household'
import { db } from '../src/db/client'
import { accounts } from '../src/db/schema'
import { call, join, newHousehold } from './helpers'

/*
 * One household must never see or change another's people or links,
 * whatever ids it sends.
 */
describe('household isolation', () => {
  it('keeps two households apart on every endpoint', async () => {
    const a = await newHousehold('Sam')
    const aMember = await join(a.cookie, 'Noor', 'member')
    const aInvite = (await call('/household/invites', { body: { role: 'viewer' }, cookie: a.cookie })).json!
    const b = await newHousehold('Robin')

    const seen = await call('/household', { cookie: b.cookie })
    expect(seen.json!.household.id).not.toBe(a.householdId)
    expect(seen.json!.members.map((m: { userId: string }) => m.userId)).toEqual([b.userId])
    expect(seen.json!.invites.map((i: { id: string }) => i.id)).not.toContain(aInvite.id)

    const attempts = [
      call(`/household/members/${aMember.userId}`, { method: 'PATCH', body: { role: 'owner' }, cookie: b.cookie }),
      call(`/household/members/${aMember.userId}`, { method: 'DELETE', cookie: b.cookie }),
      call(`/household/members/${aMember.userId}/recovery-link`, { method: 'POST', cookie: b.cookie }),
      call(`/household/invites/${aInvite.id}`, { method: 'DELETE', cookie: b.cookie }),
    ]
    for (const res of await Promise.all(attempts)) expect(res.status).toBe(404)

    // Nothing changed in household A.
    const after = await call('/household', { cookie: a.cookie })
    expect(after.json!.members).toHaveLength(2)
    expect(after.json!.members.find((m: { userId: string }) => m.userId === aMember.userId).role).toBe('member')
    expect(after.json!.invites.find((i: { id: string }) => i.id === aInvite.id).status).toBe('pending')
  })

  it('shows shared accounts to everyone and personal ones only to their owner', async () => {
    const a = await newHousehold('Sam')
    const noor = await join(a.cookie, 'Noor', 'member')
    const b = await newHousehold('Robin')
    const base = { type: 'savings', liquid: true, kind: 'asset' } as const
    await db.insert(accounts).values([
      { ...base, householdId: a.householdId, name: 'Joint', ownerUserId: null },
      { ...base, householdId: a.householdId, name: "Sam's", ownerUserId: a.userId },
      { ...base, householdId: a.householdId, name: "Noor's", ownerUserId: noor.userId },
      { ...base, householdId: b.householdId, name: "Robin's joint", ownerUserId: null },
    ])

    const namesFor = async (userId: string, householdId: string, role: 'owner' | 'member') => {
      const where = householdData({ userId, householdId, role, name: '', email: '' }).visibleAccounts()
      const rows = await db.select({ name: accounts.name }).from(accounts).where(and(where))
      return rows.map((r) => r.name).toSorted()
    }
    expect(await namesFor(a.userId, a.householdId, 'owner')).toEqual(['Joint', "Sam's"])
    expect(await namesFor(noor.userId, a.householdId, 'member')).toEqual(['Joint', "Noor's"])
    expect(await namesFor(b.userId, b.householdId, 'owner')).toEqual(["Robin's joint"])
  })
})
