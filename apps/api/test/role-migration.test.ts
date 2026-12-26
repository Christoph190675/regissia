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

const migrations = fileURLToPath(new URL('../migrations', import.meta.url))
const DATABASE = 'regissia_test_roles'
const databaseUrl = Object.assign(new URL(adminDatabaseUrl), { pathname: `/${DATABASE}` }).href

/** Copie des migrations qui précèdent le passage d'AGENT à ASSISTANT. */
async function olderMigrations(folder: string) {
  await cp(migrations, folder, { recursive: true })
  const journal = join(folder, 'meta/_journal.json')
  const content = JSON.parse(await readFile(journal, 'utf8')) as { entries: { idx: number }[] }
  await writeFile(journal, JSON.stringify({ ...content, entries: content.entries.filter(({ idx }) => idx < 12) }))
}

test('chaque compte garde sur les assistants les droits qu’il avait sur les agents', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'regissia-'))
  const admin = new pg.Client({ connectionString: adminDatabaseUrl })
  await admin.connect()
  await admin.query(`drop database if exists ${DATABASE} with (force)`)
  await admin.query(`create database ${DATABASE}`)
  const client = new pg.Client({ connectionString: databaseUrl })
  await client.connect()
  const rights = async (feature: string) =>
    (
      await client.query({
        text: `select u.email, string_agg(c.claim, ',' order by c.claim) from "user" u
          join user_role r on r.user_id = u.id and r.role = $1
          left join user_role_claim c on c.user_id = u.id and c.role = r.role
          group by u.email order by u.email`,
        values: [feature],
        rowMode: 'array',
      })
    ).rows
  try {
    await olderMigrations(folder)
    await migrate(drizzle({ client }), { migrationsFolder: folder })
    await client.query(`with o as (insert into organization (name) values ('Fleurs') returning id)
      insert into "user" (organization_id, name, email, terms_version, terms_accepted_at)
      select o.id, e, e || '@example.com', '1', now() from o, unnest(array['camille', 'hugo', 'lea']) e`)
    await client.query(`insert into user_role select id, 'AGENT' from "user" where name <> 'hugo'`)
    await client.query(`insert into user_role select id, 'WORKSPACE' from "user"`)
    await client.query(`insert into user_role_claim select id, 'AGENT', unnest(array['READ', 'EXPORT'])
      from "user" where name = 'camille'`)
    await client.query(`insert into user_role_claim select id, 'WORKSPACE', 'READ' from "user"`)
    const before = await rights('AGENT')
    const spaces = await rights('WORKSPACE')
    expect(before).toEqual([
      ['camille@example.com', 'EXPORT,READ'],
      ['lea@example.com', null],
    ])

    await applyMigrations(databaseUrl)
    expect(await rights('ASSISTANT')).toEqual(before)
    expect(await rights('WORKSPACE')).toEqual(spaces)
    expect(await rights('AGENT')).toEqual([])
    const { rows } = await client.query(`select label, feature, is_default,
      (select count(*)::int from role_claim where role = name) claims from role where name = 'ASSISTANT'`)
    expect(rows).toEqual([{ label: 'Assistants', feature: 'ASSISTANT', is_default: true, claims: 6 }])
  } finally {
    await client.end()
    await admin.query(`drop database ${DATABASE} with (force)`)
    await admin.end()
    await rm(folder, { recursive: true })
  }
})
