import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = mkdtempSync(join(tmpdir(), 'networth-test-'))
process.env.DATABASE_URL = `file:${join(dir, 'test.db').replaceAll('\\', '/')}`
process.env.PUBLIC_URL = 'http://localhost:5173'

const { runMigrations } = await import('../src/db/migrate')
await runMigrations(fileURLToPath(new URL('../drizzle', import.meta.url)))
