import { describe, expect, it } from 'vitest'
import { call, newHousehold } from './helpers'

describe('passkeys', () => {
  it('offers registration only to a signed-in user, bound to the app host', async () => {
    expect((await call('/auth/passkey/generate-register-options')).status).toBe(401)
    const owner = await newHousehold()
    const res = await call('/auth/passkey/generate-register-options', { cookie: owner.cookie })
    expect(res.status).toBe(200)
    expect(res.json).toMatchObject({ rp: { id: 'localhost', name: 'Networth' }, user: { name: owner.email } })
  })

  it('offers sign-in options without a session', async () => {
    const res = await call('/auth/passkey/generate-authenticate-options')
    expect(res.status).toBe(200)
    expect(res.json!.challenge).toBeTruthy()
  })
})
