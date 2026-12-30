import { and, asc, eq, sql } from 'drizzle-orm'
import type { Database } from './database.ts'
import type { Component, Presentation, Provider } from './providers/provider.ts'
import { describeSource, fingerprintOfSource, openInstalled, type Description, type Problem } from './sandbox/installed.ts'
import { assistant, component, connector, organization } from './schema.ts'
import type { Tool } from './tools/tool.ts'

export const MAX_COMPONENTS = 10

/** Un composant installé s'écrit ainsi dans un connecteur : il ne peut pas passer pour une IA fournie. */
const PREFIX = 'installe:'
const providerOf = (slug: string) => `${PREFIX}${slug}`

/** Une IA proposée dans une organisation, fournie ou installée. */
export type Described = Presentation & {
  provider: string
  keepsAssistants: boolean
  usesTools: (model: string) => boolean
  /** Domaines que son code peut joindre, ou rien pour une IA fournie. */
  hosts: string[] | null
}
export type Usable = Described & { open: (key: string) => Provider }

export type Catalog = {
  /** Outils que les assistants peuvent utiliser. */
  tools: Map<string, Tool>
  /** Toutes les IA de l'organisation, dans l'ordre alphabétique. N'exécute aucun code installé. */
  list(organizationId: string): Promise<Described[]>
  /** Une IA prête à l'emploi. Son code est celui de cet instant, même s'il est remplacé ensuite. */
  find(organizationId: string, provider: string): Promise<Usable | undefined>
}

type CatalogOptions = {
  db: Database
  tools: Map<string, Tool>
  provided: Map<string, Component>
  testUrl: string | undefined
  onCleanupError: (error: unknown) => void
}

// Sans le code, qui n'est lu que pour s'en servir.
const described = {
  slug: component.slug,
  app: component.app,
  company: component.company,
  icon: component.icon,
  keyUrl: component.keyUrl,
  hosts: component.hosts,
  notice: component.notice,
  keepsAssistants: component.keepsAssistants,
}

export function createCatalog({ db, tools, provided, testUrl, onCleanupError }: CatalogOptions): Catalog {
  const describe = ({ id, open: _open, ...presentation }: Component): Described => ({
    ...presentation,
    provider: id,
    hosts: null,
  })
  const describeInstalled = ({ slug, icon, notice, ...row }: Omit<typeof component.$inferSelect, 'organizationId' | 'source' | 'installedAt'>) => ({
    ...row,
    ...(icon !== null && { icon }),
    ...(notice !== null && { notice }),
    provider: providerOf(slug),
    // Son code ne reçoit que la demande : il ne sait pas appeler Regissia en retour.
    usesTools: () => false,
  })
  return {
    tools,

    async list(organizationId) {
      const rows = await db.select(described).from(component).where(eq(component.organizationId, organizationId))
      return [...[...provided.values()].map(describe), ...rows.map(describeInstalled)].sort((a, b) =>
        a.app.localeCompare(b.app, 'fr'),
      )
    },

    async find(organizationId, provider) {
      const known = provided.get(provider)
      if (known) return { ...describe(known), open: (key) => known.open({ key, testUrl, onCleanupError }) }
      if (!provider.startsWith(PREFIX)) return undefined
      const [row] = await db
        .select({ ...described, source: component.source })
        .from(component)
        .where(bySlug(organizationId, provider.slice(PREFIX.length)))
      if (!row) return undefined
      const { source, ...rest } = row
      const { hosts, keepsAssistants } = rest
      return {
        ...describeInstalled(rest),
        open: (key) =>
          openInstalled({ owner: organizationId, source, hosts, keepsAssistants }, { key, testUrl, onCleanupError }),
      }
    },
  }
}

const bySlug = (organizationId: string, slug: string) =>
  and(eq(component.organizationId, organizationId), eq(component.slug, slug))

/** IA de l'organisation, avec ce qui s'en sert. */
export async function listComponents(db: Database, catalog: Catalog, organizationId: string) {
  const all = await catalog.list(organizationId)
  const uses = await db
    .select({
      provider: connector.provider,
      connectors: sql<number>`count(distinct ${connector.id})::int`,
      assistants: sql<number>`count(${assistant.id})::int`,
    })
    .from(connector)
    .leftJoin(assistant, eq(assistant.connectorId, connector.id))
    .where(eq(connector.organizationId, organizationId))
    .groupBy(connector.provider)
  const dates = await db
    .select({ slug: component.slug, installedAt: component.installedAt })
    .from(component)
    .where(eq(component.organizationId, organizationId))
    .orderBy(asc(component.slug))
  return all.map(({ keepsAssistants: _keeps, usesTools: _uses, ...one }) => {
    const installed = dates.find(({ slug }) => providerOf(slug) === one.provider)
    const { connectors = 0, assistants = 0 } = uses.find(({ provider }) => provider === one.provider) ?? {}
    return { ...one, slug: installed?.slug ?? null, installedAt: installed?.installedAt ?? null, connectors, assistants }
  })
}

export type Preview = Omit<Description, 'keepsAssistants'> & {
  fingerprint: string
  /** Un composant de même identifiant est déjà installé. */
  replaces: boolean
  addedHosts: string[]
}

/** Lit un fichier et dit ce que son installation changerait, sans rien enregistrer. */
export async function previewComponent(
  db: Database,
  organizationId: string,
  source: string,
): Promise<{ status: 'ok'; component: Preview } | ({ status: 'invalid_component' } & Problem)> {
  const read = await describeSource(organizationId, source)
  if ('problem' in read) return { status: 'invalid_component', ...read }
  const { keepsAssistants: _keeps, ...description } = read.description
  const [current] = await db
    .select({ hosts: component.hosts })
    .from(component)
    .where(bySlug(organizationId, description.slug))
  return {
    status: 'ok',
    component: {
      ...description,
      fingerprint: fingerprintOfSource(source),
      replaces: current !== undefined,
      addedHosts: current ? description.hosts.filter((host) => !current.hosts.includes(host)) : [],
    },
  }
}

/** Installe ou remplace un composant. `fingerprint` est celle du fichier que l'ADMIN a accepté. */
export async function installComponent(
  db: Database,
  organizationId: string,
  slug: string,
  { source, fingerprint }: { source: string; fingerprint: string },
): Promise<{ status: 'ok' | 'changed' | 'too_many_components' } | ({ status: 'invalid_component' } & Problem)> {
  if (fingerprintOfSource(source) !== fingerprint) return { status: 'changed' }
  const read = await describeSource(organizationId, source)
  if ('problem' in read) return { status: 'invalid_component', ...read }
  const { icon = null, notice = null, ...description } = read.description
  if (description.slug !== slug) return { status: 'changed' }
  const values = { ...description, icon, notice, source, installedAt: new Date() }
  return db.transaction(async (tx) => {
    // Une seule installation à la fois par organisation, pour compter sans erreur.
    await tx
      .select({ id: organization.id })
      .from(organization)
      .where(eq(organization.id, organizationId))
      .for('update')
    const installed = await tx
      .select({ slug: component.slug })
      .from(component)
      .where(eq(component.organizationId, organizationId))
    if (installed.length >= MAX_COMPONENTS && !installed.some((row) => row.slug === slug)) {
      return { status: 'too_many_components' }
    }
    await tx
      .insert(component)
      .values({ organizationId, ...values })
      .onConflictDoUpdate({ target: [component.organizationId, component.slug], set: values })
    return { status: 'ok' }
  })
}

/** Les connecteurs restent : ils sont signalés comme n'étant plus pris en charge. */
export async function removeComponent(db: Database, organizationId: string, slug: string) {
  const removed = await db.delete(component).where(bySlug(organizationId, slug)).returning({ slug: component.slug })
  return { status: removed.length > 0 ? ('ok' as const) : ('not_found' as const) }
}
