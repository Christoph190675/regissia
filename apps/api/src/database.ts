import { fileURLToPath } from 'node:url'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'
import * as schema from './schema.ts'

export type Database = NodePgDatabase<typeof schema>

const migrationsFolder = fileURLToPath(new URL('../migrations', import.meta.url))

export function createPool(databaseUrl: string): pg.Pool {
  return new pg.Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 3_000,
    query_timeout: 10_000,
  })
}

export function createDatabase(pool: pg.Pool): Database {
  return drizzle({ client: pool, schema })
}

export async function applyMigrations(databaseUrl: string): Promise<void> {
  // Une seule connexion, sans limite de durée : une migration peut être longue.
  const client = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 3_000 })
  await client.connect()
  try {
    // Évite que deux serveurs lancés en même temps migrent la base ensemble.
    await client.query("select pg_advisory_lock(hashtext('regissia-migrations'))")
    await migrate(drizzle({ client }), { migrationsFolder })
  } finally {
    await client.end()
  }
}

/** Règle de la base qui a refusé un enregistrement. */
export const constraintOf = (error: unknown) =>
  error instanceof Error ? (error.cause as { constraint?: string } | undefined)?.constraint : undefined
