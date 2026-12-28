import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'
import { expect, test } from 'vitest'
import { applyMigrations } from '../src/database.ts'
import { adminDatabaseUrl } from './test-database.ts'

const DATABASE = 'regissia_test_composants'
const databaseUrl = Object.assign(new URL(adminDatabaseUrl), { pathname: `/${DATABASE}` }).href

test('connecteurs, envois et résultats sont conservés, avec le nom de leur IA', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'regissia-'))
  const admin = new pg.Client({ connectionString: adminDatabaseUrl })
  await admin.connect()
  await admin.query(`drop database if exists ${DATABASE} with (force)`)
  await admin.query(`create database ${DATABASE}`)
  const client = new pg.Client({ connectionString: databaseUrl })
  await client.connect()
  const read = async (table: string) => (await client.query(`select * from ${table} order by 1, 2, 3`)).rows
  try {
    // Les migrations qui précèdent les composants.
    await cp(fileURLToPath(new URL('../migrations', import.meta.url)), folder, { recursive: true })
    const journal = join(folder, 'meta/_journal.json')
    const content = JSON.parse(await readFile(journal, 'utf8')) as { entries: { idx: number }[] }
    await writeFile(journal, JSON.stringify({ ...content, entries: content.entries.filter(({ idx }) => idx < 14) }))
    await migrate(drizzle({ client }), { migrationsFolder: folder })

    const { rows } = await client.query(`with o as (insert into organization (name) values ('Fleurs') returning id),
      w as (insert into workspace (organization_id, name) select id, 'Clients' from o returning id, organization_id)
      insert into assistant (organization_id, workspace_id, name, description, answer_when, answer_task, answer_result,
        answer_sources, answer_storage, answer_delivery)
      select organization_id, id, 'Devis', 'd', 'a', 'b', 'c', 'd', 'e', 'f' from w returning id, organization_id`)
    const values = [rows[0].organization_id, rows[0].id]
    await client.query(
      `insert into connector (organization_id, name, provider, model, model_label, encrypted_key, key_hint, status, checked_at)
        select $1, p, p, 'm', 'M', 'cle', '1234', 'connected', now() from unnest(array['anthropic', 'openai']) p`,
      values.slice(0, 1),
    )
    await client.query(
      `insert into assistant_upload select $1, $2, id, 'r', '1', 'devis', 'f', now() from connector`,
      values,
    )
    await client.query(
      `insert into run (organization_id, assistant_id, connector_name, provider, model_label, request, status, finished_at)
        select $1, $2, name, provider, 'M', 'Un devis', 'done', now() from connector`,
      values,
    )
    const before = { connector: await read('connector'), run: await read('run'), upload: await read('assistant_upload') }

    await applyMigrations(databaseUrl)
    const names = { anthropic: ['Claude', 'Anthropic'], openai: ['ChatGPT', 'OpenAI'] }
    const appOf = (row: { provider: string }) => names[row.provider as keyof typeof names]
    expect(await read('assistant_upload')).toEqual(before.upload)
    expect(await read('connector')).toEqual(
      before.connector.map((row) => ({ ...row, provider_app: appOf(row)[0], accepted_hosts: null })),
    )
    expect(await read('run')).toEqual(
      before.run.map((row) => ({ ...row, provider_app: appOf(row)[0], provider_company: appOf(row)[1] })),
    )
    expect(before.run).toHaveLength(2)
  } finally {
    await client.end()
    await admin.query(`drop database ${DATABASE} with (force)`)
    await admin.end()
    await rm(folder, { recursive: true })
  }
})
