import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts', 'src/cli.ts'],
  format: ['esm'],
  target: 'node26',
  clean: true,
  // core ships TypeScript source, so bundle it into the API output
  noExternal: ['@networth/core'],
})
