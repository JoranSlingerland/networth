import { cents, formatEuro } from '@networth/core'
import { config } from './config'
import { runMigrations } from './db/migrate'
import { serverRecoveryLink } from './households/recovery'
import { SheetError } from './import/sheet'
import { importSheet, readSheetFolder } from './import/write'

/*
 * Commands for whoever runs the server:
 *   node dist/cli.js recovery-link <email>
 *   node dist/cli.js import-sheet <owner email> <folder with CSV downloads> [--dry-run]
 * In Docker: docker compose exec networth-api node dist/cli.js recovery-link you@example.nl
 */

const args = process.argv.slice(2)
const [command, ...rest] = args.filter((a) => !a.startsWith('--'))
const dryRun = args.includes('--dry-run')

const USAGE = `Usage:
  node dist/cli.js recovery-link <email>
  node dist/cli.js import-sheet <owner email> <folder> [--dry-run]`

if (command === 'recovery-link' && rest[0]) {
  await runMigrations()
  const link = await serverRecoveryLink(rest[0])
  if (!link) {
    console.error('Nobody in a household has that email address.')
    process.exit(1)
  }
  console.log(`One-time sign-in link, valid until ${link.expiresAt.toISOString()}:\n${config.publicUrl}/invite/${link.token}`)
} else if (command === 'import-sheet' && rest[0] && rest[1]) {
  await runMigrations()
  try {
    const result = await importSheet({ email: rest[0], files: readSheetFolder(rest[1]), dryRun })
    if (!result.ok) {
      console.error(result.reason)
      for (const m of result.mismatches ?? []) {
        const sheet = m.sheetCents === null ? 'no total' : formatEuro(cents(m.sheetCents))
        console.error(`  ${m.month}  sheet ${sheet}  import ${formatEuro(cents(m.importCents))}`)
      }
      process.exit(1)
    }
    const { sheet, months } = result
    const closed = sheet.accounts.filter((a) => a.closedMonth).length
    const rates = sheet.accounts.reduce((n, a) => n + a.rates.length, 0)
    const range = `${sheet.balances.map((b) => b.month).toSorted()[0]} to ${sheet.balances
      .map((b) => b.month)
      .toSorted()
      .at(-1)}`
    console.log(`${result.written ? 'Imported' : 'Dry run, nothing written'}: ${months} months (${range}), every one matching the Totals tab.`)
    console.log(`  ${sheet.accounts.length} accounts (${closed} closed), ${sheet.balances.length} balances, ${rates} return rates`)
    console.log(`  ${sheet.buckets.length} buckets, ${sheet.oneOffs.length} one-off months`)
    if (result.written) console.log('All accounts are shared. Each person can make their own accounts personal on the Accounts page.')
  } catch (error) {
    if (!(error instanceof SheetError)) throw error
    console.error(`The sheet can't be imported yet. Nothing was written.\n${error.problems.map((p) => `  ${p}`).join('\n')}`)
    process.exit(1)
  }
} else {
  console.error(USAGE)
  process.exit(2)
}
