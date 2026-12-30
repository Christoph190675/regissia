import { useEffect, useState } from 'react'
import { ask } from './api.ts'
import type { CompetenceCard } from './competences.ts'
import type { AssistantTool, ToolSetting } from './tools.ts'

/** `unsupported` : son composant est absent. `key_to_renew` : son composant peut joindre une adresse de plus. */
export type ConnectorStatus = 'connected' | 'to_check' | 'unsupported' | 'key_to_renew'
export const INSTALLED = 'Installé par votre organisation'

export type ConnectorChoice = {
  id: string
  name: string
  provider: string
  /** Nom de l'IA, connu des utilisateurs. */
  app: string
  /** Image SVG, si le composant en a une. */
  icon: string | null
  /** Son composant a été installé par l'organisation. */
  installed: boolean
  modelLabel: string
  status: ConnectorStatus
  /** Son modèle sait utiliser des outils. */
  usesTools: boolean
}
/** Connecteur d'un assistant. `company` : société qui reçoit les données et facture. */
export type AssistantConnector = ConnectorChoice & { company: string; notice: string | null }
/** `not_needed` : l'IA ne conserve pas les assistants, ils lui sont transmis à chaque lancement. */
export type Upload = { state: 'never' | 'up_to_date' | 'outdated' | 'not_needed'; uploadedAt: string | null }

export type Assistant = {
  id: string
  name: string
  description: string
  workspace: { id: string; name: string }
  context: { text: string; complete: boolean }
  competences: CompetenceCard[]
  tools: AssistantTool[]
  connector: AssistantConnector | null
  upload: Upload
}

export type AssistantInput = {
  name: string
  description: string
  connectorId: string | null
  competenceIds: string[]
  tools: ToolSetting[]
}

export type AssistantCard = Pick<Assistant, 'id' | 'name' | 'description' | 'upload'> & {
  connectorName: string | null
  /** IA du connecteur. */
  app: string | null
  icon: string | null
}
export type RunStatus = 'running' | 'done' | 'failed'
export type RecentRun = {
  id: string
  assistantId: string
  assistantName: string
  request: string
  status: RunStatus
  /** Une demande d'accord attend la personne qui l'a lancé. */
  waiting: boolean
  createdAt: string
}

export const MAX_NAME = 60
export const MAX_DESCRIPTION = 200

export const assistantAddress = (workspaceId: string, id: string) => `/espaces/${workspaceId}/assistants/${id}`

export const runStatusLabels: Record<RunStatus, string> = {
  running: 'En cours',
  done: 'Terminé',
  failed: 'Échec',
}

/** Délai avant de relire l'état des travaux en cours. */
export const POLL = 3_000

type SpaceAssistants = { assistants?: AssistantCard[]; runs?: RecentRun[]; failed?: boolean }
const nothingLoaded: SpaceAssistants = {}

/** Assistants d'un espace et leurs travaux du jour, relus tant qu'un travail est en cours. */
export function useSpaceAssistants(id: string | undefined, enabled: boolean, version: unknown): SpaceAssistants {
  const [loaded, setLoaded] = useState<SpaceAssistants & { id: string }>()

  useEffect(() => {
    if (!id || !enabled) return
    let left = false
    let timer: ReturnType<typeof setTimeout> | undefined
    async function load() {
      const midnight = new Date()
      midnight.setHours(0, 0, 0, 0)
      const [cards, recent] = await Promise.all([
        ask<{ assistants: AssistantCard[] }>('GET', `/api/workspaces/${id}/assistants`),
        ask<{ runs: RecentRun[] }>('GET', `/api/workspaces/${id}/runs?since=${midnight.toISOString()}`),
      ])
      if (left) return
      if (cards.result !== 'ok' || recent.result !== 'ok') return setLoaded({ id: id!, failed: true })
      const { runs } = recent.data
      setLoaded({ id: id!, assistants: cards.data.assistants, runs })
      if (runs.some(({ status }) => status === 'running')) timer = setTimeout(load, POLL)
    }
    void load()
    return () => {
      left = true
      clearTimeout(timer)
    }
  }, [id, enabled, version])

  return loaded && loaded.id === id ? loaded : nothingLoaded
}
