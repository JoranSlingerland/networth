import { describe, expect, it } from 'vitest'
import { ensureSetupLink } from '../src/households/invites'
import { accept, call, uniqueEmail } from './helpers'

describe('first start', () => {
  it('offers a one-time owner link until someone signs up', async () => {
    const first = await ensureSetupLink()
    const second = await ensureSetupLink()
    expect(first).toBeTruthy()
    // A restart replaces the link, so an old one in the logs stops working.
    expect((await call(`/invites/${first}`)).status).toBe(410)
    expect((await call(`/invites/${second}`)).json).toMatchObject({ kind: 'join', role: 'owner' })

    const owner = await accept(second!, { name: 'Sam', email: uniqueEmail('Sam') })
    expect((await call('/me', { cookie: owner.cookie })).json!.role).toBe('owner')
    expect(await ensureSetupLink()).toBeUndefined()
  })
})
