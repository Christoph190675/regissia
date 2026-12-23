import { expect, test } from 'vitest'
import { readConfig } from '../src/config.ts'

const production = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://base/regissia',
  APP_URL: 'https://app.example.com/',
  AUTH_SECRET: 'une-cle-aleatoire-suffisamment-longue',
  SMTP_URL: 'smtps://envoi.example.com',
  MAIL_FROM: 'Regissia <bonjour@example.com>',
}

test('utilise les services locaux en développement', () => {
  expect(readConfig({})).toMatchObject({ production: false, port: 3000, trustedProxies: 0 })
})

test('accepte une configuration de production complète', () => {
  expect(readConfig(production)).toMatchObject({ appUrl: 'https://app.example.com' })
})

test.each(['DATABASE_URL', 'APP_URL', 'AUTH_SECRET', 'SMTP_URL', 'MAIL_FROM'])(
  'refuse de démarrer en production sans %s',
  (name) => {
    expect(() => readConfig({ ...production, [name]: undefined })).toThrow(name)
  },
)

test('refuse une adresse non chiffrée ou une clé trop courte en production', () => {
  expect(() => readConfig({ ...production, APP_URL: 'http://app.example.com' })).toThrow('APP_URL')
  expect(() => readConfig({ ...production, AUTH_SECRET: 'courte' })).toThrow('AUTH_SECRET')
})

test('refuse un port invalide', () => {
  expect(() => readConfig({ PORT: 'abc' })).toThrow('PORT')
})
