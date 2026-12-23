import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Les fichiers partagent une même base de test, donc ils passent l'un après l'autre.
  test: { globalSetup: './test/setup-database.ts', fileParallelism: false },
})
