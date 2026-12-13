import { sheetImportInput } from '@networth/core'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { requireMember, requireRole, type AppEnv } from '../http/session'
import { valid } from '../http/validate'
import { importSheet } from '../import/write'

export const importRoutes = new Hono<AppEnv>()
  .use('/import/*', requireMember)

  /** Checks the sheet (dryRun) or imports it. Owners only: it fills the whole household. */
  .post(
    '/import/sheet',
    requireRole('owner'),
    bodyLimit({ maxSize: 12 * 1024 * 1024, onError: (c) => c.json({ error: 'These files are too large to be the sheet.' }, 413) }),
    valid('json', sheetImportInput),
    async (c) => c.json(await importSheet(c.get('member'), c.req.valid('json'))),
  )
