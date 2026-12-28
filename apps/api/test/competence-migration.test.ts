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

const DATABASE = 'regissia_test_competences'
const databaseUrl = Object.assign(new URL(adminDatabaseUrl), { pathname: `/${DATABASE}` }).href

test('la mission de chaque assistant devient sa première compétence, sans rien perdre', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'regissia-'))
  const admin = new pg.Client({ connectionString: adminDatabaseUrl })
  await admin.connect()
  await admin.query(`drop database if exists ${DATABASE} with (force)`)
  await admin.query(`create database ${DATABASE}`)
  const client = new pg.Client({ connectionString: databaseUrl })
  await client.connect()
  const read = async (query: string) => (await client.query(query)).rows
  const kept = async () => ({
    assistants: await read('select id, organization_id, workspace_id, connector_id, name, description from assistant order by id'),
    uploads: await read('select * from assistant_upload'),
    runs: await read('select * from run'),
  })
  try {
    // Les migrations qui précèdent les compétences.
    await cp(fileURLToPath(new URL('../migrations', import.meta.url)), folder, { recursive: true })
    const journal = join(folder, 'meta/_journal.json')
    const content = JSON.parse(await readFile(journal, 'utf8')) as { entries: { idx: number }[] }
    await writeFile(journal, JSON.stringify({ ...content, entries: content.entries.filter(({ idx }) => idx < 16) }))
    await migrate(drizzle({ client }), { migrationsFolder: folder })

    await client.query(`with o as (insert into organization (name) values ('Fleurs'), ('Atelier') returning id, name)
      insert into workspace (organization_id, name) select id, name || n from o, generate_series(1, 4) n`)
    const long = 'x'.repeat(60)
    // Espace, nom et mission corrigée à la main.
    const assistants = [
      ['Fleurs1', 'Devis', null],
      ['Fleurs1', 'devis (2)', null],
      ['Fleurs2', 'DEVIS', 'Fais un devis.\n\nEn une page.'],
      ['Fleurs1', long, null],
      ['Fleurs2', long, null],
      ['Atelier1', 'Devis', null],
    ]
    for (const [index, values] of assistants.entries()) {
      await client.query(
        `insert into assistant (organization_id, workspace_id, name, description, answer_when, answer_task, answer_result,
          answer_sources, answer_storage, answer_delivery, mission, created_at)
          select organization_id, id, $2, 'd', E'Quand ?\\nSouvent', 'Faire', 'Bon', 'Web', 'Ici', 'Un mot', $3, now() + $4 * interval '1 second'
          from workspace where name = $1`,
        [...values, index],
      )
    }
    await client.query(`insert into connector (organization_id, name, provider, provider_app, model, model_label, encrypted_key, key_hint, status, checked_at)
      select id, 'Claude', 'anthropic', 'Claude', 'm', 'M', 'cle', '1234', 'connected', now() from organization where name = 'Fleurs'`)
    await client.query(`insert into assistant_upload select a.organization_id, a.id, c.id, 'r', '1', 'devis', 'f', now()
      from assistant a join connector c using (organization_id) where a.name = 'Devis'`)
    await client.query(`insert into run (organization_id, assistant_id, connector_name, provider, provider_app, provider_company, model_label, request, status, finished_at)
      select organization_id, id, 'Claude', 'anthropic', 'Claude', 'Anthropic', 'M', 'Un devis', 'done', now() from assistant`)
    const before = await kept()
    expect([before.uploads.length, before.runs.length]).toEqual([1, 6])

    await applyMigrations(databaseUrl)
    expect(await kept()).toEqual(before)
    const composed = [
      'Quand utiliser cet assistant :\nQuand ?\nSouvent',
      'Ce qu’il faut faire :\nFaire',
      'Le résultat attendu et comment le choisir :\nBon',
      'Où chercher les informations :\nWeb',
      'Où ranger les résultats :\nIci',
      'Ce qui est remis à la fin :\nUn mot',
    ].join('\n\n')
    const found = await read(`select w.name as space, a.name as assistant, c.name, c.description, c.activity, c.audience || c.checks || c.limits as rest
      from assistant a join workspace w on w.id = a.workspace_id
      join assistant_competence l on l.assistant_id = a.id join competence c on c.id = l.competence_id
      order by a.created_at`)
    const names = ['Devis', 'devis (2)', 'DEVIS (3)', long, `${'x'.repeat(56)} (2)`, 'Devis']
    expect(found).toEqual(
      assistants.map(([space, assistant, mission], index) => ({
        space,
        assistant,
        name: names[index],
        description: 'Quand ?\nSouvent',
        activity: mission ?? composed,
        rest: '',
      })),
    )
  } finally {
    await client.end()
    await admin.query(`drop database ${DATABASE} with (force)`)
    await admin.end()
    await rm(folder, { recursive: true })
  }
})
