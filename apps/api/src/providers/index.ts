import { createAnthropic } from './anthropic.ts'
import { createOpenAI } from './openai.ts'
import type { Provider } from './provider.ts'

export const PROVIDERS = ['anthropic', 'openai'] as const
export type ProviderName = (typeof PROVIDERS)[number]
export type OpenProvider = (name: ProviderName, key: string) => Provider

/** `testUrl` : fausse IA locale, qui remplace les deux fournisseurs pendant les tests. */
export function createProviders(testUrl: string | undefined, onCleanupError: (error: unknown) => void): OpenProvider {
  return (name, key) => {
    if (name === 'anthropic') {
      const baseURL = testUrl ? `${testUrl}/anthropic` : 'https://api.anthropic.com'
      return createAnthropic({ key, baseURL, onCleanupError })
    }
    const baseURL = testUrl ? `${testUrl}/openai/v1` : 'https://api.openai.com/v1'
    return createOpenAI({ key, baseURL, onCleanupError }, testUrl ? 20 : undefined)
  }
}
