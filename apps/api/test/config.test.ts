import { expect, test } from 'vitest'
import { readConfig } from '../src/config.ts'

test('utilise la base locale en développement', () => {
  expect(readConfig({})).toMatchObject({ production: false, port: 3000 })
})

test('refuse de démarrer en production sans adresse de base', () => {
  expect(() => readConfig({ NODE_ENV: 'production' })).toThrow('DATABASE_URL')
})

test('refuse un port invalide', () => {
  expect(() => readConfig({ PORT: 'abc' })).toThrow('PORT')
})
