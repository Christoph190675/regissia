import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { isIcon } from '../providers/provider.ts'
import type { Tool } from './tool.ts'

export const TOOLS = new URL('./', import.meta.url)

/** Trouve les outils du catalogue : un dossier par outil. Un outil mal décrit empêche le démarrage. */
export async function loadTools(...directories: URL[]): Promise<Map<string, Tool>> {
  const found: Tool[] = []
  for (const directory of directories) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = new URL(`${entry.name}/index.ts`, directory)
      if (!entry.isDirectory() || !existsSync(file)) continue
      const { default: tool } = (await import(file.href)) as { default?: Partial<Tool> }
      const problem = problemOf(entry.name, tool) ?? (found.some(({ id }) => id === tool!.id) ? 'identifiant en double' : undefined)
      if (problem) throw new Error(`Outil « ${entry.name} » : ${problem}.`)
      found.push(tool as Tool)
    }
  }
  return new Map(found.sort((a, b) => a.name.localeCompare(b.name, 'fr')).map((tool) => [tool.id, tool]))
}

function problemOf(directory: string, tool: Partial<Tool> | undefined): string | undefined {
  if (!tool) return 'aucun export par défaut'
  if (tool.id !== directory || !/^[a-z0-9-]{1,40}$/.test(directory)) return '« id » absent ou différent du dossier'
  for (const field of ['name', 'company', 'summary', 'access'] as const) if (!tool[field]) return `« ${field} » absent`
  for (const field of ['url', 'manageUrl'] as const) {
    if (!tool[field]?.startsWith('https://')) return `« ${field} » absent ou invalide`
  }
  if (!isIcon(tool.icon)) return '« icon » absent ou invalide'
  return Array.isArray(tool.reads) && tool.reads.length > 0 ? undefined : '« reads » absent'
}
