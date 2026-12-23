import { readConfig } from './config.ts'
import { createDatabase, createPool } from './database.ts'
import { makeSuperAdmin } from './roles.ts'

const email = process.argv[2]
if (!email) {
  console.error('Indiquez l’adresse du compte : npm run super-admin -- camille@exemple.fr')
  process.exit(1)
}

const pool = createPool(readConfig(process.env).databaseUrl)
try {
  if (await makeSuperAdmin(createDatabase(pool), email)) {
    console.log('Ce compte est maintenant SUPER_ADMIN.')
  } else {
    console.error('Aucun compte confirmé avec cette adresse. Inscrivez-vous d’abord dans l’application.')
    process.exitCode = 1
  }
} finally {
  await pool.end()
}
