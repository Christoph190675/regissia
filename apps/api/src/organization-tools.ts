import { and, count, eq } from 'drizzle-orm'
import type { Described } from './components.ts'
import type { Database } from './database.ts'
import { assistantTool, organizationTool, toolAccount } from './schema.ts'
import { isConfigured, type ToolServices } from './tool-accounts.ts'
import type { Tool } from './tools/tool.ts'

/** Pourquoi un outil ne marche pas avec une IA : ce modèle n'en utilise pas, ou l'outil est réservé à d'autres. */
export type Incompatibility = 'no_tools' | 'reserved'

/** `model` : celui du connecteur. Sans information contraire, l'IA est réputée savoir utiliser des outils. */
export function incompatibilityOf(tool: Tool, component: Described, model: string): Incompatibility | undefined {
  if (!component.usesTools(model)) return 'no_tools'
  return tool.onlyWith && !tool.onlyWith.includes(component.provider) ? 'reserved' : undefined
}

export async function activeTools(db: Pick<Database, 'select'>, organizationId: string): Promise<Set<string>> {
  const rows = await db
    .select({ tool: organizationTool.tool })
    .from(organizationTool)
    .where(eq(organizationTool.organizationId, organizationId))
  return new Set(rows.map(({ tool }) => tool))
}

/** Présentation d'un outil. `components` donne le nom des IA auxquelles il est réservé. */
export const presentTool = ({ id, name, company, icon, summary, onlyWith, similar }: Tool, components: Described[]) => ({
  id,
  name,
  company,
  icon,
  summary,
  onlyWith: onlyWith
    ? onlyWith.map((provider) => ({ provider, app: components.find((one) => one.provider === provider)?.app ?? provider }))
    : null,
  similar: similar ?? [],
})

/** Outils actifs de l'organisation, ou tout le catalogue avec son usage pour un ADMIN. */
export async function listTools(services: ToolServices, components: Described[], organizationId: string, admin: boolean) {
  const { db, catalog } = services
  const active = await activeTools(db, organizationId)
  const all = [...catalog.values()].map((tool) => ({ ...presentTool(tool, components), active: active.has(tool.id) }))
  if (!admin) return all.filter((tool) => tool.active)
  const usage = async (table: typeof assistantTool | typeof toolAccount) =>
    new Map(
      (
        await db
          .select({ tool: table.tool, total: count() })
          .from(table)
          .where(eq(table.organizationId, organizationId))
          .groupBy(table.tool)
      ).map(({ tool, total }) => [tool, total]),
    )
  const assistants = await usage(assistantTool)
  const accounts = await usage(toolAccount)
  return all.map((tool) => ({
    ...tool,
    configured: isConfigured(services, catalog.get(tool.id)!),
    assistants: assistants.get(tool.id) ?? 0,
    accounts: accounts.get(tool.id) ?? 0,
  }))
}

export async function activateTool(
  services: ToolServices,
  organizationId: string,
  id: string,
): Promise<{ status: 'ok' | 'not_found' | 'not_configured' }> {
  const tool = services.catalog.get(id)
  if (!tool) return { status: 'not_found' }
  if (!isConfigured(services, tool)) return { status: 'not_configured' }
  await services.db.insert(organizationTool).values({ organizationId, tool: id }).onConflictDoNothing()
  return { status: 'ok' }
}

/** La base efface avec lui les comptes reliés et les liaisons commencées. Les assistants le gardent, comme indisponible. */
export async function deactivateTool(db: Database, organizationId: string, id: string) {
  const deleted = await db
    .delete(organizationTool)
    .where(and(eq(organizationTool.organizationId, organizationId), eq(organizationTool.tool, id)))
    .returning({ tool: organizationTool.tool })
  return { status: deleted.length > 0 ? ('ok' as const) : ('not_found' as const) }
}
