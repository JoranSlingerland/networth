import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { db } from '../src/db/client'
import { auditLog } from '../src/db/schema'
import { call, join, newHousehold } from './helpers'

const savings = { name: 'Joint savings', institution: 'Spaarbank', type: 'savings', liquid: true, kind: 'asset', ownerUserId: null }
const mortgage = { name: 'Mortgage', type: 'mortgage', liquid: false, kind: 'liability', ownerUserId: null }

async function addAccount(cookie: string, body: Record<string, unknown>) {
  const res = await call('/accounts', { body, cookie })
  expect(res.status).toBe(201)
  return res.json!.id as string
}

describe('accounts', () => {
  it('creates, lists in order, renames and closes an account', async () => {
    const { cookie } = await newHousehold()
    const a = await addAccount(cookie, savings)
    const b = await addAccount(cookie, mortgage)

    const list = await call('/accounts', { cookie })
    expect(list.json!.accounts.map((x: { id: string }) => x.id)).toEqual([a, b])
    expect(list.json!.accounts[0]).toMatchObject({ name: 'Joint savings', institution: 'Spaarbank', active: true, closedMonth: null, rates: [] })
    expect(list.json!.accounts[1].institution).toBeNull()

    expect((await call(`/accounts/${a}`, { method: 'PATCH', body: { name: 'Shared savings' }, cookie })).status).toBe(204)
    expect((await call(`/accounts/${a}`, { method: 'PATCH', body: { closedMonth: '2026-11-01' }, cookie })).status).toBe(204)
    const closed = (await call('/accounts', { cookie })).json!.accounts[0]
    expect(closed).toMatchObject({ name: 'Shared savings', institution: 'Spaarbank', active: false, closedMonth: '2026-11-01' })

    expect((await call(`/accounts/${a}`, { method: 'PATCH', body: { closedMonth: null }, cookie })).status).toBe(204)
    expect((await call('/accounts', { cookie })).json!.accounts[0].active).toBe(true)
  })

  it("refuses to make an account someone else's", async () => {
    const owner = await newHousehold()
    const noor = await join(owner.cookie, 'Noor', 'member')
    const res = await call('/accounts', { body: { ...savings, ownerUserId: noor.userId }, cookie: owner.cookie })
    expect(res.status).toBe(400)
    expect(res.json!.error).toMatch(/shared or your own/)
    expect((await call('/accounts', { body: { ...savings, ownerUserId: owner.userId }, cookie: owner.cookie })).status).toBe(201)
  })

  it('deletes an empty account, but one with history only closes', async () => {
    const { cookie } = await newHousehold()
    const empty = await addAccount(cookie, savings)
    const used = await addAccount(cookie, savings)
    await call('/balances', { method: 'PUT', body: { month: '2026-11-01', balances: [{ accountId: used, valueCents: 100 }] }, cookie })

    expect((await call(`/accounts/${empty}`, { method: 'DELETE', cookie })).status).toBe(204)
    const refused = await call(`/accounts/${used}`, { method: 'DELETE', cookie })
    expect(refused.status).toBe(409)
    expect(refused.json!.error).toMatch(/Close it instead/)
    // An asset with balances can't turn into a liability: the stored signs would be wrong.
    expect((await call(`/accounts/${used}`, { method: 'PATCH', body: { kind: 'liability' }, cookie })).status).toBe(409)
  })

  it('gives readable validation errors', async () => {
    const { cookie } = await newHousehold()
    const res = await call('/accounts', { body: { ...savings, type: 'boat' }, cookie })
    expect(res.status).toBe(400)
    expect(res.json!.error).toMatch(/^type: /)
    expect((await call('/accounts/not-a-uuid', { method: 'PATCH', body: { name: 'x' }, cookie })).status).toBe(400)
    const id = await addAccount(cookie, savings)
    expect((await call(`/accounts/${id}`, { method: 'PATCH', body: {}, cookie })).json!.error).toBe('Nothing to change')
  })
})

describe('return rates', () => {
  it('keeps a rate history per account, replacing a month set twice', async () => {
    const { cookie } = await newHousehold()
    const id = await addAccount(cookie, savings)
    const put = (validFrom: string, annualRate: number) => call(`/accounts/${id}/rates/${validFrom}`, { method: 'PUT', body: { annualRate }, cookie })
    expect((await put('2024-01-01', 0.021)).status).toBe(204)
    expect((await put('2020-01-01', 0.0025)).status).toBe(204)
    expect((await put('2024-01-01', 0.019)).status).toBe(204)
    expect((await put('2024-02-15', 0.02)).status).toBe(400)
    expect((await put('2024-03-01', -1)).status).toBe(400)

    const rates = () => call('/accounts', { cookie }).then((r) => r.json!.accounts[0].rates)
    expect(await rates()).toEqual([
      { validFrom: '2020-01-01', annualRate: 0.0025 },
      { validFrom: '2024-01-01', annualRate: 0.019 },
    ])
    expect((await call(`/accounts/${id}/rates/2020-01-01`, { method: 'DELETE', cookie })).status).toBe(204)
    expect((await call(`/accounts/${id}/rates/2020-01-01`, { method: 'DELETE', cookie })).status).toBe(404)
    expect(await rates()).toEqual([{ validFrom: '2024-01-01', annualRate: 0.019 }])
  })
})

describe('balances', () => {
  it('saves a month, overwrites it, and shows last month beside it', async () => {
    const { cookie, householdId, userId } = await newHousehold()
    const sav = await addAccount(cookie, savings)
    const mort = await addAccount(cookie, mortgage)
    const save = (month: string, balances: unknown[]) => call('/balances', { method: 'PUT', body: { month, balances }, cookie })

    expect(
      (
        await save('2026-10-01', [
          { accountId: sav, valueCents: 1_000_00 },
          { accountId: mort, valueCents: -300_000_00 },
        ])
      ).status,
    ).toBe(204)
    expect((await save('2026-11-01', [{ accountId: sav, valueCents: 900_00 }])).status).toBe(204)
    expect((await save('2026-11-01', [{ accountId: sav, valueCents: 1_200_00, note: 'Bonus' }])).status).toBe(204)

    const nov = await call('/months/2026-11-01', { cookie })
    expect(nov.json).toMatchObject({
      month: '2026-11-01',
      complete: false,
      accounts: [
        { accountId: sav, valueCents: 1_200_00, previousCents: 1_000_00, note: 'Bonus', enteredBy: userId },
        { accountId: mort, valueCents: null, previousCents: -300_000_00 },
      ],
    })
    expect((await call('/months/2026-10-01', { cookie })).json!.complete).toBe(true)

    const all = await call('/balances?from=2026-11-01', { cookie })
    expect(all.json!.balances).toEqual([{ accountId: sav, month: '2026-11-01', valueCents: 1_200_00, source: 'manual', note: 'Bonus', enteredBy: userId }])
    expect((await call('/balances?from=2026-11-15', { cookie })).status).toBe(400)

    // The audit log names the balance, never its amount.
    const log = await db.select().from(auditLog).where(eq(auditLog.householdId, householdId))
    expect(log.filter((l) => l.action === 'balance.set').map((l) => l.entityId)).toContain(`${sav}@2026-11-01`)
    expect(JSON.stringify(log)).not.toContain('120000')
  })

  it('saves nothing when one balance in the month is wrong', async () => {
    const { cookie } = await newHousehold()
    const sav = await addAccount(cookie, savings)
    const mort = await addAccount(cookie, mortgage)
    const res = await call('/balances', {
      method: 'PUT',
      body: {
        month: '2026-11-01',
        balances: [
          { accountId: sav, valueCents: 500 },
          { accountId: mort, valueCents: 300_000_00 },
        ],
      },
      cookie,
    })
    expect(res.status).toBe(400)
    expect(res.json!.error).toMatch(/Mortgage is a liability/)
    expect((await call('/balances', { cookie })).json!.balances).toEqual([])

    const twice = await call('/balances', {
      method: 'PUT',
      body: {
        month: '2026-11-01',
        balances: [
          { accountId: sav, valueCents: 1 },
          { accountId: sav, valueCents: 2 },
        ],
      },
      cookie,
    })
    expect(twice.status).toBe(400)
    const floats = await call('/balances', { method: 'PUT', body: { month: '2026-11-01', balances: [{ accountId: sav, valueCents: 1.5 }] }, cookie })
    expect(floats.status).toBe(400)
  })

  it('expects an account from its first month until it closed', async () => {
    const { cookie } = await newHousehold()
    const old = await addAccount(cookie, savings)
    const later = await addAccount(cookie, { ...savings, name: 'Later' })
    await call('/balances', { method: 'PUT', body: { month: '2020-01-01', balances: [{ accountId: old, valueCents: 100 }] }, cookie })
    await call('/balances', { method: 'PUT', body: { month: '2024-01-01', balances: [{ accountId: later, valueCents: 100 }] }, cookie })
    await call(`/accounts/${old}`, { method: 'PATCH', body: { closedMonth: '2024-09-01' }, cookie })

    const ids = async (m: string) => (await call(`/months/${m}`, { cookie })).json!.accounts.map((a: { accountId: string }) => a.accountId)
    expect(await ids('2020-01-01')).toEqual([old])
    expect(await ids('2024-09-01')).toEqual([old, later])
    expect(await ids('2024-10-01')).toEqual([later])
  })

  it('deletes a single balance', async () => {
    const { cookie } = await newHousehold()
    const sav = await addAccount(cookie, savings)
    await call('/balances', { method: 'PUT', body: { month: '2026-11-01', balances: [{ accountId: sav, valueCents: 100 }] }, cookie })
    expect((await call(`/balances/${sav}/2026-11-01`, { method: 'DELETE', cookie })).status).toBe(204)
    expect((await call(`/balances/${sav}/2026-11-01`, { method: 'DELETE', cookie })).status).toBe(404)
  })
})

describe('buckets and one-off months', () => {
  it('keeps fixed and growing buckets', async () => {
    const { cookie } = await newHousehold()
    const fixed = await call('/buckets', { body: { name: 'Summer holiday', amountCents: 3000_00 }, cookie })
    expect(fixed.status).toBe(201)
    const growing = await call('/buckets', { body: { name: 'Next car', amountCents: 0, monthlyAccrualCents: 200_00, startMonth: '2024-01-01' }, cookie })
    expect(growing.status).toBe(201)
    const halfRule = await call('/buckets', { body: { name: 'Broken', amountCents: 0, monthlyAccrualCents: 200_00 }, cookie })
    expect(halfRule.status).toBe(400)
    expect(halfRule.json!.error).toMatch(/start month/)

    const id = fixed.json!.id
    expect((await call(`/buckets/${id}`, { method: 'PUT', body: { name: 'Holiday', amountCents: 2500_00 }, cookie })).status).toBe(204)
    expect((await call('/buckets', { cookie })).json!.buckets).toEqual([
      { id, name: 'Holiday', amountCents: 2500_00, monthlyAccrualCents: null, startMonth: null },
      { id: growing.json!.id, name: 'Next car', amountCents: 0, monthlyAccrualCents: 200_00, startMonth: '2024-01-01' },
    ])
    expect((await call(`/buckets/${id}`, { method: 'DELETE', cookie })).status).toBe(204)
    expect((await call(`/buckets/${id}`, { method: 'DELETE', cookie })).status).toBe(404)
  })

  it('marks, renames and clears one-off months', async () => {
    const { cookie } = await newHousehold()
    const put = (m: string, note: string) => call(`/one-off-months/${m}`, { method: 'PUT', body: { note }, cookie })
    expect((await put('2025-08-01', 'Kitchen')).status).toBe(204)
    expect((await put('2025-08-01', 'New kitchen')).status).toBe(204)
    expect((await put('2022-06-01', 'Bought the house')).status).toBe(204)
    expect((await put('2022-06-01', '  ')).status).toBe(400)
    expect((await call('/one-off-months', { cookie })).json!.oneOffMonths).toEqual([
      { month: '2022-06-01', note: 'Bought the house' },
      { month: '2025-08-01', note: 'New kitchen' },
    ])
    expect((await call('/one-off-months/2025-08-01', { method: 'DELETE', cookie })).status).toBe(204)
    expect((await call('/one-off-months/2025-08-01', { method: 'DELETE', cookie })).status).toBe(404)
  })
})
