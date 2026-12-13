import { accountInput, accountPatch, bucketInput, monthlyEntryInput, monthSchema, oneOffInput, rateInput } from '@networth/core'
import { Hono } from 'hono'
import * as z from 'zod'
import { financeData } from '../data/finances'
import { requireMember, requireRole, type AppEnv } from '../http/session'
import { valid } from '../http/validate'

const monthField = monthSchema
const idParam = valid('param', z.object({ id: z.uuid() }))
const rateParam = valid('param', z.object({ id: z.uuid(), validFrom: monthField }))
const balanceParam = valid('param', z.object({ accountId: z.uuid(), month: monthField }))
const monthParam = valid('param', z.object({ month: monthField }))
/** Viewers read; owners and members change the money. */
const canEdit = requireRole('owner', 'member')

export const financeRoutes = new Hono<AppEnv>()
  .use('/accounts', requireMember)
  .use('/accounts/*', requireMember)
  .use('/balances', requireMember)
  .use('/balances/*', requireMember)
  .use('/months/*', requireMember)
  .use('/buckets', requireMember)
  .use('/buckets/*', requireMember)
  .use('/one-off-months', requireMember)
  .use('/one-off-months/*', requireMember)

  .get('/accounts', async (c) => c.json({ accounts: await financeData(c.get('member')).accounts() }))

  .post('/accounts', canEdit, valid('json', accountInput), async (c) => {
    return c.json(await financeData(c.get('member')).createAccount(c.req.valid('json')), 201)
  })

  .patch('/accounts/:id', canEdit, idParam, valid('json', accountPatch), async (c) => {
    await financeData(c.get('member')).updateAccount(c.req.valid('param').id, c.req.valid('json'))
    return c.body(null, 204)
  })

  .delete('/accounts/:id', canEdit, idParam, async (c) => {
    await financeData(c.get('member')).deleteAccount(c.req.valid('param').id)
    return c.body(null, 204)
  })

  .put('/accounts/:id/rates/:validFrom', canEdit, rateParam, valid('json', rateInput), async (c) => {
    const { id, validFrom } = c.req.valid('param')
    await financeData(c.get('member')).setRate(id, validFrom, c.req.valid('json').annualRate)
    return c.body(null, 204)
  })

  .delete('/accounts/:id/rates/:validFrom', canEdit, rateParam, async (c) => {
    const { id, validFrom } = c.req.valid('param')
    await financeData(c.get('member')).deleteRate(id, validFrom)
    return c.body(null, 204)
  })

  .get('/balances', valid('query', z.object({ from: monthField.optional(), to: monthField.optional() })), async (c) => {
    return c.json({ balances: await financeData(c.get('member')).balances(c.req.valid('query')) })
  })

  .put('/balances', canEdit, valid('json', monthlyEntryInput), async (c) => {
    await financeData(c.get('member')).saveMonth(c.req.valid('json'))
    return c.body(null, 204)
  })

  .delete('/balances/:accountId/:month', canEdit, balanceParam, async (c) => {
    const { accountId, month } = c.req.valid('param')
    await financeData(c.get('member')).deleteBalance(accountId, month)
    return c.body(null, 204)
  })

  .get('/months/:month', monthParam, async (c) => c.json(await financeData(c.get('member')).month(c.req.valid('param').month)))

  .get('/buckets', async (c) => c.json({ buckets: await financeData(c.get('member')).buckets() }))

  .post('/buckets', canEdit, valid('json', bucketInput), async (c) => {
    return c.json(await financeData(c.get('member')).createBucket(c.req.valid('json')), 201)
  })

  .put('/buckets/:id', canEdit, idParam, valid('json', bucketInput), async (c) => {
    await financeData(c.get('member')).replaceBucket(c.req.valid('param').id, c.req.valid('json'))
    return c.body(null, 204)
  })

  .delete('/buckets/:id', canEdit, idParam, async (c) => {
    await financeData(c.get('member')).deleteBucket(c.req.valid('param').id)
    return c.body(null, 204)
  })

  .get('/one-off-months', async (c) => c.json({ oneOffMonths: await financeData(c.get('member')).oneOffMonths() }))

  .put('/one-off-months/:month', canEdit, monthParam, valid('json', oneOffInput), async (c) => {
    await financeData(c.get('member')).setOneOff(c.req.valid('param').month, c.req.valid('json').note)
    return c.body(null, 204)
  })

  .delete('/one-off-months/:month', canEdit, monthParam, async (c) => {
    await financeData(c.get('member')).deleteOneOff(c.req.valid('param').month)
    return c.body(null, 204)
  })
