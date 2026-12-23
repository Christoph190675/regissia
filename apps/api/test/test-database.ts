import { readConfig } from '../src/config.ts'

/** Base séparée, recréée à chaque lancement : les tests ne touchent jamais vos données. */
export const TEST_DATABASE = 'regissia_test'

export const adminDatabaseUrl = readConfig(process.env).databaseUrl

const url = new URL(adminDatabaseUrl)
url.pathname = `/${TEST_DATABASE}`
export const testDatabaseUrl = url.href
