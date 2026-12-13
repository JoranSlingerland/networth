import { serve } from '@hono/node-server'
import { app } from './app'
import { config } from './config'
import { runMigrations } from './db/migrate'
import { ensureSetupLink } from './households/invites'

const port = Number(process.env.PORT ?? 3000)

await runMigrations()

const setupToken = await ensureSetupLink()
if (setupToken) {
  console.log(`No users yet. Open this link within 24 hours to create the owner account:\n${config.publicUrl}/invite/${setupToken}`)
}

serve({ fetch: app.fetch, port }, (info) => {
  // Never log amounts or account names here.
  console.log(`networth api listening on :${info.port}`)
})
