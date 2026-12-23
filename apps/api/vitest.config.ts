import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Sur GitHub, il n'y a pas de fichier .env : les valeurs viennent de ci.yml.
const envFile = fileURLToPath(new URL('../../.env', import.meta.url))
if (existsSync(envFile)) process.loadEnvFile(envFile)

export default defineConfig({
  // Les fichiers partagent une même base de test, donc ils passent l'un après l'autre.
  test: { globalSetup: './test/setup-database.ts', fileParallelism: false },
})
