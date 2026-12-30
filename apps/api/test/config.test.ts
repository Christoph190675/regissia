import { expect, test } from 'vitest'
import { readConfig } from '../src/config.ts'

const complete = {
  NODE_ENV: 'production',
  PORT: '3000',
  POSTGRES_HOST: 'base.example.com',
  POSTGRES_PORT: '5432',
  POSTGRES_USER: 'regissia',
  POSTGRES_PASSWORD: 'p@ss/mot:clé?',
  POSTGRES_DB: 'regissia',
  APP_URL: 'https://app.example.com/',
  AUTH_SECRET: 'une-cle-aleatoire-suffisamment-longue',
  CONNECTOR_SECRET: 'une-autre-cle-aleatoire-assez-longue',
  SMTP_URL: 'smtps://envoi.example.com',
  MAIL_FROM: 'Regissia <bonjour@example.com>',
  TRUSTED_PROXIES: '1',
}

test('lit une configuration complète', () => {
  const config = readConfig(complete)
  expect(config).toMatchObject({
    production: true,
    port: 3000,
    appUrl: 'https://app.example.com',
    trustedProxies: 1,
  })
  const database = new URL(config.databaseUrl)
  expect(database.host).toBe('base.example.com:5432')
  expect(decodeURIComponent(database.password)).toBe(complete.POSTGRES_PASSWORD)
})

test.each(Object.keys(complete).filter((name) => name !== 'NODE_ENV'))(
  'refuse de démarrer sans %s, même en développement',
  (name) => {
    const env = { ...complete, NODE_ENV: 'development', [name]: undefined }
    expect(() => readConfig(env)).toThrow(name)
  },
)

test('refuse une adresse non chiffrée en production, et une clé trop courte', () => {
  expect(() => readConfig({ ...complete, APP_URL: 'http://app.example.com' })).toThrow('APP_URL')
  expect(() => readConfig({ ...complete, AUTH_SECRET: 'courte' })).toThrow('AUTH_SECRET')
  expect(() => readConfig({ ...complete, CONNECTOR_SECRET: 'courte' })).toThrow('CONNECTOR_SECRET')
})

test('refuse la fausse IA des tests en production', () => {
  const AI_TEST_URL = 'http://127.0.0.1:4010'
  expect(() => readConfig({ ...complete, AI_TEST_URL })).toThrow('AI_TEST_URL')
  expect(readConfig({ ...complete, NODE_ENV: 'development', AI_TEST_URL }).aiTestUrl).toBe(AI_TEST_URL)
})

test('refuse un port invalide', () => {
  expect(() => readConfig({ ...complete, PORT: 'abc' })).toThrow('PORT')
})

test('démarre sans inscription chez Google, mais pas avec une inscription incomplète', () => {
  expect(readConfig(complete).google).toBeUndefined()
  expect(readConfig({ ...complete, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' }).google).toBeUndefined()
  expect(() => readConfig({ ...complete, GOOGLE_CLIENT_ID: 'client' })).toThrow('GOOGLE_CLIENT_SECRET')
  expect(readConfig({ ...complete, GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'cle' }).google).toEqual({
    clientId: 'client',
    clientSecret: 'cle',
  })
})
