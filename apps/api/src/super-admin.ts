import { readConfig } from './config.ts'
import { createDatabase, createPool } from './database.ts'
import { makeSuperAdmin } from './roles.ts'

const email = process.argv[2]
if (!email) {
  console.error('Indiquez l’adresse du compte : npm run super-admin -- camille@exemple.fr')
  process.exit(1)
}

const problems = {
  not_found: 'Aucun compte confirmé avec cette adresse. Inscrivez-vous d’abord dans l’application.',
  tenant_taken: 'L’organisation « Regissia » a déjà son compte, et n’en accepte qu’un seul.',
  last_admin: 'Ce compte est le seul ADMIN de son organisation. Nommez-y d’abord un autre ADMIN.',
}

const pool = createPool(readConfig(process.env).databaseUrl)
try {
  const result = await makeSuperAdmin(createDatabase(pool), email)
  if (result === 'ok') {
    console.log('Ce compte est maintenant SUPER_ADMIN, dans l’organisation « Regissia ».')
  } else {
    console.error(problems[result])
    process.exitCode = 1
  }
} finally {
  await pool.end()
}
