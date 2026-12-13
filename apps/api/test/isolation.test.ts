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

/*
 * The money endpoints: another household, and another member's personal
 * accounts, look exactly like ids that don't exist.
 */
describe('finance isolation', () => {
  const base = { type: 'savings', liquid: true, kind: 'asset', institution: null } as const
  const month = '2026-11-01'

  async function setUp() {
    const sam = await newHousehold('Sam')
    const noor = await join(sam.cookie, 'Noor', 'member')
    const viewer = await join(sam.cookie, 'Kim', 'viewer')
    const robin = await newHousehold('Robin')
    const add = async (cookie: string, name: string, ownerUserId: string | null) =>
      (await call('/accounts', { body: { ...base, name, ownerUserId }, cookie })).json!.id as string
    const joint = await add(sam.cookie, 'Joint', null)
    const samOwn = await add(sam.cookie, "Sam's", sam.userId)
    const noorOwn = await add(noor.cookie, "Noor's", noor.userId)
    for (const [cookie, id] of [
      [sam.cookie, joint],
      [sam.cookie, samOwn],
      [noor.cookie, noorOwn],
    ] as const) {
      await call(`/accounts/${id}/rates/2020-01-01`, { method: 'PUT', body: { annualRate: 0.02 }, cookie })
      await call('/balances', { method: 'PUT', body: { month, balances: [{ accountId: id, valueCents: 100_00 }] }, cookie })
    }
    const bucket = (await call('/buckets', { body: { name: 'Holiday', amountCents: 500_00 }, cookie: sam.cookie })).json!.id as string
    await call(`/one-off-months/${month}`, { method: 'PUT', body: { note: 'Bonus' }, cookie: sam.cookie })
    return { sam, noor, viewer, robin, joint, samOwn, noorOwn, bucket }
  }

  /** Every call that names an account or balance by id. */
  const byAccount = (accountId: string, cookie: string) => [
    call(`/accounts/${accountId}`, { method: 'PATCH', body: { name: 'Mine now' }, cookie }),
    call(`/accounts/${accountId}`, { method: 'PATCH', body: { ownerUserId: null }, cookie }),
    call(`/accounts/${accountId}`, { method: 'DELETE', cookie }),
    call(`/accounts/${accountId}/rates/2020-01-01`, { method: 'PUT', body: { annualRate: 0.5 }, cookie }),
    call(`/accounts/${accountId}/rates/2020-01-01`, { method: 'DELETE', cookie }),
    call('/balances', { method: 'PUT', body: { month, balances: [{ accountId, valueCents: 1 }] }, cookie }),
    call(`/balances/${accountId}/${month}`, { method: 'DELETE', cookie }),
  ]
  const byBucket = (bucket: string, cookie: string) => [
    call(`/buckets/${bucket}`, { method: 'PUT', body: { name: 'Mine now', amountCents: 1 }, cookie }),
    call(`/buckets/${bucket}`, { method: 'DELETE', cookie }),
  ]

  const names = async (cookie: string) => (await call('/accounts', { cookie })).json!.accounts.map((a: { name: string }) => a.name)

  it('keeps another household out of every finance endpoint', async () => {
    const s = await setUp()
    const { cookie } = s.robin

    for (const id of [s.joint, s.samOwn, s.noorOwn]) {
      for (const res of await Promise.all(byAccount(id, cookie))) expect(res.status).toBe(404)
    }
    for (const res of await Promise.all(byBucket(s.bucket, cookie))) expect(res.status).toBe(404)
    expect((await call(`/one-off-months/${month}`, { method: 'DELETE', cookie })).status).toBe(404)

    // Robin's reads hold none of Sam's household.
    expect(await names(cookie)).toEqual([])
    expect((await call('/balances', { cookie })).json!.balances).toEqual([])
    expect((await call(`/months/${month}`, { cookie })).json!.accounts).toEqual([])
    expect((await call('/buckets', { cookie })).json!.buckets).toEqual([])
    expect((await call('/one-off-months', { cookie })).json!.oneOffMonths).toEqual([])

    // A one-off of the same month is Robin's own, and leaves Sam's note alone.
    await call(`/one-off-months/${month}`, { method: 'PUT', body: { note: 'Robin' }, cookie })
    await expectUnchanged(s)
  })

  it("keeps a member out of another member's personal accounts", async () => {
    const s = await setUp()
    expect(await names(s.sam.cookie)).toEqual(['Joint', "Sam's"])
    expect(await names(s.noor.cookie)).toEqual(['Joint', "Noor's"])
    const noorSees = (await call('/balances', { cookie: s.noor.cookie })).json!.balances.map((b: { accountId: string }) => b.accountId)
    expect(noorSees.toSorted()).toEqual([s.joint, s.noorOwn].toSorted())

    // Buckets belong to the household, so only the account calls apply here.
    for (const res of await Promise.all(byAccount(s.samOwn, s.noor.cookie))) expect(res.status).toBe(404)
    for (const res of await Promise.all(byAccount(s.noorOwn, s.sam.cookie))) expect(res.status).toBe(404)
    // The owner of the household has no way in either.
    expect((await call(`/months/${month}`, { cookie: s.sam.cookie })).json!.accounts.map((a: { name: string }) => a.name)).toEqual(['Joint', "Sam's"])
    await expectUnchanged(s)
  })

  it('lets a viewer read but change nothing', async () => {
    const s = await setUp()
    const { cookie } = s.viewer
    expect(await names(cookie)).toEqual(['Joint'])
    expect((await call('/buckets', { cookie })).json!.buckets).toHaveLength(1)

    const writes = [
      ...byAccount(s.joint, cookie),
      ...byBucket(s.bucket, cookie),
      call('/accounts', { body: { ...base, name: 'New', ownerUserId: null }, cookie }),
      call('/buckets', { body: { name: 'New', amountCents: 1 }, cookie }),
      call(`/one-off-months/${month}`, { method: 'PUT', body: { note: 'Changed' }, cookie }),
      call(`/one-off-months/${month}`, { method: 'DELETE', cookie }),
    ]
    for (const res of await Promise.all(writes)) {
      expect(res.status).toBe(403)
      expect(res.json!.error).toMatch(/Viewers/)
    }
    await expectUnchanged(s)
  })

  it('refuses all of it when signed out', async () => {
    const s = await setUp()
    const reads = ['/accounts', '/balances', `/months/${month}`, '/buckets', '/one-off-months'].map((p) => call(p))
    for (const res of await Promise.all([...reads, ...byAccount(s.joint, ''), ...byBucket(s.bucket, '')])) expect(res.status).toBe(401)
  })

  async function expectUnchanged(s: Awaited<ReturnType<typeof setUp>>) {
    for (const [cookie, ids] of [
      [s.sam.cookie, [s.joint, s.samOwn]],
      [s.noor.cookie, [s.noorOwn]],
    ] as const) {
      const list = (await call('/accounts', { cookie })).json!.accounts
      for (const id of ids) {
        const a = list.find((x: { id: string }) => x.id === id)
        expect(a.name).not.toBe('Mine now')
        expect(a.rates).toEqual([{ validFrom: '2020-01-01', annualRate: 0.02 }])
      }
      const values = (await call('/balances', { cookie })).json!.balances.map((b: { valueCents: number }) => b.valueCents)
      expect(values.every((v: number) => v === 100_00)).toBe(true)
      expect(values).toHaveLength(ids.length + (cookie === s.noor.cookie ? 1 : 0))
    }
    expect(await names(s.noor.cookie)).toContain("Noor's")
    expect((await call('/buckets', { cookie: s.sam.cookie })).json!.buckets).toEqual([
      { id: s.bucket, name: 'Holiday', amountCents: 500_00, monthlyAccrualCents: null, startMonth: null },
    ])
    expect((await call('/one-off-months', { cookie: s.sam.cookie })).json!.oneOffMonths).toEqual([{ month, note: 'Bonus' }])
  }
})
