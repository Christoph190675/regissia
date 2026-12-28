import { and, asc, desc, eq, gte, inArray } from 'drizzle-orm'
import type { FastifyBaseLogger } from 'fastify'
import { findAssistant, uploadStateOf } from './assistants.ts'
import type { Catalog, Usable } from './components.ts'
import { findConnector, findUsable, markToCheck, openConnector, type ConnectorTools, type Unusable } from './connectors.ts'
import { cleanText } from './context.ts'
import type { Database } from './database.ts'
import { ProviderError, type Failure, type InputFile, type RunOutput } from './providers/provider.ts'
import { assistant, assistantUpload, organization, run, runFile, user } from './schema.ts'
import { buildAssistantSkill, uploadName, type Skill } from './skill.ts'

export const MAX_RUNNING = 5
const MAX_DURATION = 30 * 60_000
const LISTED = 20

type Connector = NonNullable<Awaited<ReturnType<typeof findConnector>>>
type Upload = typeof assistantUpload.$inferSelect
type Job = {
  id: string
  organizationId: string
  connector: Connector
  component: Usable
  skill: Skill
  /** Absent si l'IA ne conserve pas les assistants. */
  upload: Upload | undefined
  request: string
  files: InputFile[]
}

export type StartStatus = 'not_found' | 'no_competence' | 'no_connector' | 'not_uploaded' | 'outdated' | 'too_many_runs' | Unusable

/** Lance les travaux et suit ceux de ce serveur. Leur état est en base, leur exécution en mémoire. */
export function createRunner(tools: ConnectorTools, log: FastifyBaseLogger) {
  const { db } = tools
  const active = new Map<string, { controller: AbortController; finished: Promise<void> }>()

  async function start(
    organizationId: string,
    userId: string,
    assistantId: string,
    request: string,
    files: InputFile[],
  ): Promise<{ status: 'ok'; id: string } | { status: StartStatus }> {
    const found = await findAssistant(db, organizationId, assistantId)
    if (!found) return { status: 'not_found' }
    if (found.competences.length === 0) return { status: 'no_competence' }
    const { connectorId } = found.row
    const connector = connectorId && (await findConnector(db, organizationId, connectorId))
    if (!connector) return { status: 'no_connector' }
    const usable = await findUsable(tools, connector)
    if (usable.status !== 'ok') return usable
    const { component } = usable
    const uploads = await db.select().from(assistantUpload).where(eq(assistantUpload.assistantId, assistantId))
    const { state } = uploadStateOf(found.source, connectorId, uploads, component)
    const upload = component.keepsAssistants ? uploads.find((row) => row.connectorId === connectorId) : undefined
    if (state === 'never') return { status: 'not_uploaded' }
    if (state === 'outdated') return { status: 'outdated' }
    const skill = buildAssistantSkill(found.source, upload?.skillName ?? uploadName(found.source))

    const kept = files.map(({ name, content }) => ({ name: fileName(name), content }))
    const id = await db.transaction(async (tx) => {
      // Un seul lancement à la fois par organisation, pour compter sans erreur.
      await tx
        .select({ id: organization.id })
        .from(organization)
        .where(eq(organization.id, organizationId))
        .for('update')
      const running = and(eq(run.organizationId, organizationId), eq(run.status, 'running'))
      if ((await tx.$count(run, running)) >= MAX_RUNNING) return undefined
      const [created] = await tx
        .insert(run)
        .values({
          organizationId,
          assistantId,
          userId,
          connectorName: connector.name,
          provider: connector.provider,
          providerApp: component.app,
          providerCompany: component.company,
          modelLabel: connector.modelLabel,
          request: cleanText(request),
        })
        .returning({ id: run.id })
      await saveFiles(tx, organizationId, created!.id, 'input', kept)
      return created!.id
    })
    if (!id) return { status: 'too_many_runs' }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), MAX_DURATION)
    const job = { id, organizationId, connector, component, skill, upload, request: cleanText(request), files: kept }
    const finished = execute(job, controller.signal)
      .catch((error: unknown) => log.error(error, 'résultat d’un travail non enregistré'))
      .finally(() => {
        clearTimeout(timer)
        active.delete(id)
      })
    active.set(id, { controller, finished })
    return { status: 'ok', id }
  }

  async function execute(job: Job, signal: AbortSignal) {
    try {
      const { model } = job.connector
      const { skill, upload } = job
      const output = await openConnector(tools, job.connector, job.component).run({
        model,
        skill: { ...skill, ...(upload && { remote: { remoteId: upload.remoteId, remoteVersion: upload.remoteVersion } }) },
        request: job.request,
        files: job.files,
        signal,
      })
      await saveOutput(db, job, output)
    } catch (error) {
      if (error instanceof ProviderError) tools.logFailure(error)
      else log.error(error, 'travail en échec')
      const failure = error instanceof ProviderError ? await explain(job, error) : 'provider_error'
      await db
        .update(run)
        .set({ status: 'failed', failure, finishedAt: new Date() })
        .where(and(eq(run.id, job.id), eq(run.status, 'running')))
    }
  }

  /** Précise la raison d'un échec, et signale ce qu'un ADMIN ou un nouvel envoi doit réparer. */
  async function explain({ connector, component, upload }: Job, error: ProviderError): Promise<Failure> {
    const { failure, detail } = error
    if (failure === 'invalid_key') await markToCheck(db, connector.id)
    // Une demande refusée ou un élément introuvable : c'est le skill, ou le modèle.
    const unknown = failure === 'model_unavailable' || (failure === 'provider_error' && detail.status === 400)
    if (!unknown) return failure
    const { storage } = openConnector(tools, connector, component)
    const exists = !storage || !upload || (await storage.exists(upload.remoteId).catch(() => true))
    if (!exists) {
      await db
        .delete(assistantUpload)
        .where(
          and(
            eq(assistantUpload.assistantId, upload.assistantId),
            eq(assistantUpload.connectorId, upload.connectorId),
          ),
        )
      return 'skill_missing'
    }
    await markToCheck(db, connector.id)
    return 'model_unavailable'
  }

  return {
    start,
    /** Arrête les travaux dont l'assistant ou l'espace vient d'être supprimé : ils seraient facturés pour rien. */
    async stopDeleted() {
      const ids = [...active.keys()]
      if (ids.length === 0) return
      const kept = await db.select({ id: run.id }).from(run).where(inArray(run.id, ids))
      const known = new Set(kept.map(({ id }) => id))
      for (const id of ids) if (!known.has(id)) active.get(id)?.controller.abort()
    },
    /** Au démarrage, aucun travail ne tourne : ceux qui semblent en cours ont été coupés. */
    async markInterrupted() {
      await db
        .update(run)
        .set({ status: 'failed', failure: 'interrupted', finishedAt: new Date() })
        .where(eq(run.status, 'running'))
    },
    async stopAll() {
      const jobs = [...active.values()]
      for (const { controller } of jobs) controller.abort()
      await Promise.all(jobs.map(({ finished }) => finished))
    },
  }
}

export type Runner = ReturnType<typeof createRunner>

/** Enregistre le résultat, sauf si le travail a été supprimé entre-temps. */
async function saveOutput(db: Database, { id, organizationId }: Job, output: RunOutput) {
  await db.transaction(async (tx) => {
    const saved = await tx
      .update(run)
      .set({
        status: 'done',
        // PostgreSQL refuse le caractère nul.
        answer: output.answer.replaceAll('\0', ''),
        filesSkipped: output.filesSkipped,
        finishedAt: new Date(),
      })
      .where(and(eq(run.id, id), eq(run.status, 'running')))
      .returning({ id: run.id })
    if (saved.length === 0) return
    const files = output.files.map(({ name, content }) => ({ name: fileName(name), content }))
    await saveFiles(tx, organizationId, id, 'output', files)
  })
}

// Un fichier à la fois : ensemble, ils pourraient dépasser la durée permise pour une requête.
async function saveFiles(
  tx: Pick<Database, 'insert'>,
  organizationId: string,
  runId: string,
  kind: 'input' | 'output',
  files: InputFile[],
) {
  for (const { name, content } of files) {
    await tx.insert(runFile).values({ organizationId, runId, kind, name, size: content.length, content })
  }
}

/** Nom sans dossier ni caractère de contrôle. */
const fileName = (name: string) =>
  name.split(/[\\/]/).at(-1)!.replace(/\p{Cc}/gu, '').trim().slice(-200) || 'fichier'

/** Derniers travaux d'un assistant, du plus récent au plus ancien. */
export async function listRuns(db: Database, catalog: Catalog, organizationId: string, assistantId: string, userId: string) {
  const [known] = await db
    .select({ id: assistant.id })
    .from(assistant)
    .where(and(eq(assistant.organizationId, organizationId), eq(assistant.id, assistantId)))
  if (!known) return undefined
  const rows = await db
    .select({ run, author: user.name })
    .from(run)
    // Un auteur d'une autre organisation est un SUPER_ADMIN, que l'application ne montre pas.
    .leftJoin(user, and(eq(user.id, run.userId), eq(user.organizationId, organizationId)))
    .where(eq(run.assistantId, assistantId))
    .orderBy(desc(run.createdAt), desc(run.id))
    .limit(LISTED)
  const files = await db
    .select({ id: runFile.id, runId: runFile.runId, kind: runFile.kind, name: runFile.name, size: runFile.size })
    .from(runFile)
    .where(inArray(runFile.runId, rows.map((row) => row.run.id)))
    .orderBy(asc(runFile.id))
  const components = await catalog.list(organizationId)
  return rows.map(({ run: row, author }) => ({
    id: row.id,
    author,
    mine: row.userId === userId,
    connectorName: row.connectorName,
    app: row.providerApp,
    icon: components.find(({ provider }) => provider === row.provider)?.icon ?? null,
    company: row.providerCompany,
    modelLabel: row.modelLabel,
    request: row.request,
    status: row.status,
    failure: row.failure,
    answer: row.answer,
    filesSkipped: row.filesSkipped,
    createdAt: row.createdAt,
    finishedAt: row.finishedAt,
    files: files.filter(({ runId }) => runId === row.id).map(({ runId: _, ...file }) => file),
  }))
}

/** Travaux des assistants d'un espace depuis une date, pour « Aujourd'hui ». */
export const listRecentRuns = (db: Database, organizationId: string, workspaceId: string, since: Date) =>
  db
    .select({
      id: run.id,
      assistantId: run.assistantId,
      assistantName: assistant.name,
      request: run.request,
      status: run.status,
      createdAt: run.createdAt,
    })
    .from(run)
    .innerJoin(assistant, eq(assistant.id, run.assistantId))
    .where(
      and(
        eq(assistant.organizationId, organizationId),
        eq(assistant.workspaceId, workspaceId),
        gte(run.createdAt, since),
      ),
    )
    .orderBy(desc(run.createdAt), desc(run.id))
    .limit(50)

export async function findRunFile(db: Database, organizationId: string, runId: string, id: string) {
  const [file] = await db
    .select({ name: runFile.name, content: runFile.content })
    .from(runFile)
    .where(and(eq(runFile.organizationId, organizationId), eq(runFile.runId, runId), eq(runFile.id, id)))
  return file
}

/** Efface un travail terminé. `anyAuthor` : la personne peut effacer aussi ceux des autres. */
export async function deleteRun(
  db: Database,
  organizationId: string,
  id: string,
  userId: string,
  anyAuthor: boolean,
): Promise<'ok' | 'not_found' | 'forbidden' | 'still_running'> {
  const here = and(eq(run.organizationId, organizationId), eq(run.id, id))
  const [found] = await db.select({ userId: run.userId, status: run.status }).from(run).where(here)
  if (!found) return 'not_found'
  if (!anyAuthor && found.userId !== userId) return 'forbidden'
  if (found.status === 'running') return 'still_running'
  await db.delete(run).where(here)
  return 'ok'
}
