import { readFileSync } from 'node:fs'
import type { AuthorizationServerMetadata } from '@modelcontextprotocol/client'

/** Inscriptions de Regissia faites à la main, lues dans les réglages. */
export type ToolClients = { google?: { clientId: string; clientSecret: string } | undefined }

/** Comment Regissia obtient l'accès au compte d'une personne. */
export type Access =
  /** L'éditeur inscrit Regissia à la demande, et indique lui-même ses adresses. */
  | { kind: 'registration' }
  /** L'inscription vient des réglages. Sans elle, l'outil ne peut pas être activé. */
  | {
      kind: 'settings'
      client: keyof ToolClients
      server: AuthorizationServerMetadata
      scopes: string[]
      /** Paramètres propres à l'éditeur, ajoutés à l'adresse de sa page d'accord. */
      parameters: Record<string, string>
    }

/**
 * Une application que les assistants peuvent utiliser. Pour en ajouter une : créer un dossier dans
 * src/tools, dont index.ts exporte cet objet par défaut. Rien n'est à modifier dans les IA.
 */
export type Tool = {
  /** Définitif : celui du dossier. Les assistants et les comptes reliés s'y réfèrent. */
  id: string
  name: string
  /** Société qui héberge l'outil et reçoit les demandes. */
  company: string
  icon: string
  /** Ce qu'un assistant peut y faire, en une phrase. */
  summary: string
  /** Adresse MCP de l'éditeur. */
  url: string
  /** Actions vérifiées comme de simples consultations. Toute autre est une modification. */
  reads: string[]
  access: Access
  /** Page de l'éditeur où annuler un accès. */
  manageUrl: string
  /** Nom du compte relié, si les autorisations demandées permettent de le lire. */
  account?: { url: string; read: (body: unknown) => unknown }
  /** IA auxquelles l'outil est réservé, par leur identifiant. Absent : toutes. */
  onlyWith?: string[]
  /** Outils qui rendent le même service, proposés quand celui-ci ne marche pas avec l'IA choisie. */
  similar?: string[]
}

/** Lit le fichier icon.svg placé à côté de l'outil : `readIcon(import.meta.url)`. */
export const readIcon = (tool: string) => readFileSync(new URL('./icon.svg', tool), 'utf8').trim()

/** Pendant les tests, chaque adresse est remplacée par son double local. */
export const addressOf = (url: string, testUrl: string | undefined) =>
  testUrl ? url.replace(/^https:\//, testUrl) : url
