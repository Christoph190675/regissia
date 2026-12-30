import { useCallback, useEffect, useState } from 'react'
import { ask, failureText, type ApiResult } from './api.ts'
import { useOrganization } from './session.tsx'

/** Outil du catalogue. Seul un ADMIN reçoit ceux qui ne sont pas actifs, et leur usage. */
export type Tool = {
  id: string
  name: string
  /** Société qui reçoit les demandes. */
  company: string
  icon: string
  summary: string
  /** IA auxquelles il est réservé, ou rien s'il marche avec toutes. */
  onlyWith: { provider: string; app: string }[] | null
  /** Outils qui rendent le même service. */
  similar: string[]
  active: boolean
}
export type ManagedTool = Tool & { configured: boolean; assistants: number; accounts: number }

export type ToolMode = 'read' | 'approve'
export type ToolSetting = { tool: string; mode: ToolMode }
export type AccountStatus = 'linked' | 'to_relink'
type Incompatibility = 'no_tools' | 'reserved'

/** Outil d'un assistant. `account` : celui de la personne connectée. */
export type AssistantTool = ToolSetting & {
  name: string
  icon: string | null
  company: string | null
  available: boolean
  compatible: boolean
  reason: Incompatibility | null
  onlyWith: Tool['onlyWith']
  account: AccountStatus | null
}
export type ToolAccount = {
  tool: string
  name: string
  icon: string | null
  label: string | null
  status: AccountStatus
  linkedAt: string
}
export type ActionStatus = 'waiting' | 'running' | 'done' | 'failed' | 'uncertain' | 'refused' | 'expired' | 'cancelled'
/** Action demandée par une IA pendant un travail. */
export type RunAction = {
  id: string
  tool: string
  toolName: string
  icon: string | null
  actionTitle: string
  changes: boolean
  /** Ce qui était proposé, pour une modification. Rendu seulement à la personne qui a lancé le travail. */
  content: Record<string, unknown> | null
  status: ActionStatus
  createdAt: string
  /** Au-delà, une demande d'accord vaut refus. */
  deadline: string | null
}
export type ToolAction = { name: string; title: string; description: string; changes: boolean }

export const MAX_TOOLS = 5
export const modeLabels: Record<ToolMode, string> = {
  read: 'Consulter seulement',
  approve: 'Consulter et modifier avec mon accord',
}

/** Pourquoi un outil ne marche pas avec une IA, ou rien s'il marche. Même règle que le backend. */
export function incompatibilityOf(
  { onlyWith }: Pick<Tool, 'onlyWith'>,
  connector: { provider: string; usesTools: boolean } | undefined,
): Incompatibility | null {
  if (!connector) return null
  if (!connector.usesTools) return 'no_tools'
  return onlyWith && !onlyWith.some(({ provider }) => provider === connector.provider) ? 'reserved' : null
}

export const explainIncompatibility = (reason: Incompatibility, onlyWith: Tool['onlyWith']) =>
  reason === 'no_tools'
    ? 'L’IA ou le modèle de ce connecteur n’utilise pas d’outils.'
    : `Disponible uniquement avec ${listNames(onlyWith?.map(({ app }) => app) ?? [])}.`

const list = new Intl.ListFormat('fr')
export const listNames = (names: string[]) => list.format(names)

/** Page qui conduit à l'application. À ouvrir dans un nouvel onglet, pour garder la saisie en cours. */
export const linkAddress = (tool: string) => `/outils/relier/${tool}`

// Un onglet qui vient de relier un compte prévient les autres.
const CHANNEL = 'comptes-relies'
export function announceLink() {
  const channel = new BroadcastChannel(CHANNEL)
  channel.postMessage('ok')
  channel.close()
}

/** Appelle `onLinked` quand un compte vient d'être relié dans un autre onglet. */
export function useLinkNews(onLinked: () => unknown) {
  useEffect(() => {
    const channel = new BroadcastChannel(CHANNEL)
    channel.onmessage = () => void onLinked()
    return () => channel.close()
  }, [onLinked])
}

/** Comptes que la personne connectée a reliés, dans l'organisation affichée. */
export function useToolAccounts() {
  const { id } = useOrganization()
  const [accounts, setAccounts] = useState<ToolAccount[] | 'failed'>()
  const load = useCallback(async () => {
    const answer = await ask<{ accounts: ToolAccount[] }>('GET', '/api/tool-accounts')
    setAccounts(answer.result === 'ok' ? answer.data.accounts : 'failed')
  }, [])
  useEffect(() => {
    setAccounts(undefined)
    void load()
  }, [id, load])
  useLinkNews(load)
  return { accounts, load }
}

export function explainTool(result: ApiResult, name = 'Cette application'): string {
  switch (result) {
    case 'not_configured':
      return `${name} n’est pas encore configuré dans Regissia.`
    case 'tool_inactive':
      return `${name} n’est plus actif dans votre organisation.`
    case 'tool_incompatible':
      return `${name} ne marche pas avec l’IA de cet assistant.`
    case 'tool_unavailable':
      return `${name} ne répond pas pour le moment. Réessayez dans quelques minutes.`
    case 'not_linked':
      return `Votre compte ${name} n’est pas relié.`
    case 'to_relink':
      return `Votre compte ${name} est à relier de nouveau.`
    case 'link_expired':
      return 'Cette demande a expiré, a déjà servi, ou vient d’une autre organisation. Recommencez.'
    case 'access_denied':
      return `Vous n’avez pas donné votre accord à ${name}. Rien n’a été relié.`
    case 'missing_scope':
      return `Il manque une autorisation : laissez cochées toutes les cases demandées par ${name}. Rien n’a été relié.`
    case 'not_found':
      return `${name} n’est plus proposé.`
    default:
      return failureText(result)
  }
}
