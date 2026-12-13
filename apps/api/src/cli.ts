import { config } from './config'
import { runMigrations } from './db/migrate'
import { serverRecoveryLink } from './households/recovery'

/*
 * Commands for whoever runs the server:
 *   node dist/cli.js recovery-link <email>
 * In Docker: docker compose exec networth-api node dist/cli.js recovery-link you@example.nl
 */

const [command, arg] = process.argv.slice(2)

if (command === 'recovery-link' && arg) {
  await runMigrations()
  const link = await serverRecoveryLink(arg)
  if (!link) {
    console.error('Nobody in a household has that email address.')
    process.exit(1)
  }
  console.log(`One-time sign-in link, valid until ${link.expiresAt.toISOString()}:\n${config.publicUrl}/invite/${link.token}`)
} else {
  console.error('Usage: node dist/cli.js recovery-link <email>')
  process.exit(2)
}
