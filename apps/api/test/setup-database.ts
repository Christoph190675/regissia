import pg from 'pg'
import { applyMigrations } from '../src/database.ts'
import { adminDatabaseUrl, TEST_DATABASE, testDatabaseUrl } from './test-database.ts'

export default async function setup() {
  const admin = new pg.Client({ connectionString: adminDatabaseUrl })
  await admin.connect()
  await admin.query(`drop database if exists ${TEST_DATABASE} with (force)`)
  await admin.query(`create database ${TEST_DATABASE}`)
  await admin.end()
  await applyMigrations(testDatabaseUrl)
}
