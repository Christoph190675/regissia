import { and, eq } from 'drizzle-orm'
import { findAssistant } from './assistants.ts'
import { attempt, findConnector, findUsable, markToCheck, openConnector, type ConnectorTools, type Unusable } from './connectors.ts'
import { constraintOf } from './database.ts'
import { assistantUpload } from './schema.ts'
import { buildAssistantSkill, fingerprintOf, uploadName } from './skill.ts'

export type UploadStatus =
  | 'ok'
  | 'not_found'
  | 'no_connector'
  | 'no_competence'
  | 'upload_running'
  | 'invalid_key'
  /** L'IA reçoit l'assistant à chaque lancement. */
  | 'not_needed'
  | Unusable
  | 'provider_unavailable'

/** Envoie les assistants à leur IA. Un second envoi du même assistant attend la fin du premier. */
export function createUploader(tools: ConnectorTools) {
  const { db, catalog } = tools
  const sending = new Set<string>()

  async function send(organizationId: string, id: string): Promise<{ status: UploadStatus }> {
    const found = await findAssistant(db, catalog, organizationId, id)
    if (!found) return { status: 'not_found' }
    if (found.competences.length === 0) return { status: 'no_competence' }
    const { connectorId } = found.row
    const connector = connectorId && (await findConnector(db, organizationId, connectorId))
    if (!connector) return { status: 'no_connector' }

    const usable = await findUsable(tools, connector)
    if (usable.status !== 'ok') return usable
    if (!usable.component.keepsAssistants) return { status: 'not_needed' }

    const [previous] = await db
      .select()
      .from(assistantUpload)
      .where(and(eq(assistantUpload.assistantId, id), eq(assistantUpload.connectorId, connector.id)))
    const skill = buildAssistantSkill(found.source, previous?.skillName ?? uploadName(found.source))
    const result = await attempt(tools, async () => ({
      status: 'ok' as const,
      ...(await openConnector(tools, connector, usable.component).storage!.upload(skill, previous?.remoteId)),
    }))
    if (result.status === 'invalid_key') await markToCheck(db, connector.id)
    if (result.status !== 'ok') return result

    const sent = {
      remoteId: result.remoteId,
      remoteVersion: result.remoteVersion,
      skillName: skill.name,
      fingerprint: fingerprintOf(skill),
      uploadedAt: new Date(),
    }
    try {
      await db
        .insert(assistantUpload)
        .values({ organizationId, assistantId: id, connectorId: connector.id, ...sent })
        .onConflictDoUpdate({ target: [assistantUpload.assistantId, assistantUpload.connectorId], set: sent })
    } catch (error) {
      // L'assistant ou le connecteur a été supprimé pendant l'envoi.
      if (constraintOf(error)?.startsWith('assistant_upload_')) return { status: 'not_found' }
      throw error
    }
    return { status: 'ok' }
  }

  return async (organizationId: string, id: string): Promise<{ status: UploadStatus }> => {
    if (sending.has(id)) return { status: 'upload_running' }
    sending.add(id)
    try {
      return await send(organizationId, id)
    } finally {
      sending.delete(id)
    }
  }
}
