import { readConfig } from './config.ts'
import { applyMigrations } from './database.ts'

await applyMigrations(readConfig(process.env).databaseUrl)
console.log('Base de données à jour.')
