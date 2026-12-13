import { describe, expect, it } from 'vitest'
import { serverRecoveryLink } from '../src/households/recovery'
import { accept, call, newHousehold } from './helpers'

describe('recovery link from the server', () => {
  it('gets an owner back in once', async () => {
    const owner = await newHousehold()
    const link = await serverRecoveryLink(owner.email.toUpperCase())
    expect(link).toBeDefined()

    const signedIn = await accept(link!.token)
    expect(signedIn.status).toBe(200)
    expect((await call('/me', { cookie: signedIn.cookie })).json).toMatchObject({ role: 'owner', user: { id: owner.userId } })
    expect((await accept(link!.token)).status).toBe(410)
  })

  it('makes nothing for an unknown address', async () => {
    expect(await serverRecoveryLink('nobody@example.nl')).toBeUndefined()
  })
})
