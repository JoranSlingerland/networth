import { defineProject } from 'vitest/config'

export default defineProject({
  test: {
    name: 'api',
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    // Each test file gets its own database file, migrated from scratch.
    setupFiles: ['test/setup.ts'],
  },
})
