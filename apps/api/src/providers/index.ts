import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { isIcon, type Component } from './provider.ts'

export const PROVIDERS = new URL('./', import.meta.url)

/** Trouve les composants fournis : un dossier par IA. Un composant mal écrit empêche le démarrage. */
export async function loadProviders(...directories: URL[]): Promise<Map<string, Component>> {
  const found = new Map<string, Component>()
  for (const directory of directories) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = new URL(`${entry.name}/index.ts`, directory)
      if (!entry.isDirectory() || !existsSync(file)) continue
      const { default: component } = (await import(file.href)) as { default?: Partial<Component> }
      const problem = problemOf(component) ?? (found.has(component!.id!) ? `identifiant « ${component!.id} » en double` : undefined)
      if (problem) throw new Error(`Composant « ${entry.name} » : ${problem}.`)
      found.set(component!.id!, component as Component)
    }
  }
  return found
}

function problemOf(component: Partial<Component> | undefined): string | undefined {
  if (!component) return 'aucun export par défaut'
  const { id, keepsAssistants, usesTools, open, keyUrl, icon } = component
  // Les deux-points sont réservés aux composants installés.
  if (typeof id !== 'string' || !/^[a-z0-9-]+$/.test(id)) return '« id » absent ou invalide'
  for (const field of ['app', 'company'] as const) if (!component[field]) return `« ${field} » absent`
  if (!keyUrl?.startsWith('https://')) return '« keyUrl » absent ou invalide'
  if (!isIcon(icon)) return '« icon » absent ou invalide'
  if (typeof keepsAssistants !== 'boolean') return '« keepsAssistants » absent'
  if (typeof usesTools !== 'function') return '« usesTools » absent'
  return typeof open === 'function' ? undefined : '« open » absent'
}
