import { google } from '../google.ts'
import { readIcon, type Tool } from '../tool.ts'

export default {
  ...google(['gmail.readonly', 'gmail.compose', 'gmail.modify']),
  id: 'gmail',
  name: 'Gmail',
  icon: readIcon(import.meta.url),
  summary: 'Rechercher et lire vos mails, préparer des brouillons et ranger avec des libellés. Aucun envoi.',
  // « v1self » : version de Google sans envoi, réponse ni transfert.
  url: 'https://gmailmcp.googleapis.com/mcp/v1self',
  reads: ['get_draft', 'get_message', 'get_thread', 'list_drafts', 'list_filters', 'list_labels', 'search_threads'],
  account: {
    url: 'https://gmail.googleapis.com/gmail/v1/users/me/profile',
    read: (body) => (body as { emailAddress?: unknown }).emailAddress,
  },
} satisfies Tool
