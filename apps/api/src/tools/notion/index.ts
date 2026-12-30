import { readIcon, type Tool } from '../tool.ts'

export default {
  id: 'notion',
  name: 'Notion',
  company: 'Notion',
  icon: readIcon(import.meta.url),
  summary: 'Rechercher et lire vos pages et vos bases, en créer et les modifier.',
  url: 'https://mcp.notion.com/mcp',
  // Les actions confiées à l'IA de Notion n'y sont pas : elles peuvent faire plus que lire.
  reads: [
    'notion-search',
    'notion-fetch',
    'notion-get-comments',
    'notion-get-users',
    'notion-get-teams',
    'notion-get-self',
    'notion-query-data-sources',
    'notion-query-meeting-notes',
    'notion-list-pages',
    'notion-get-file-content',
  ],
  access: { kind: 'registration' },
  manageUrl: 'https://www.notion.so/profile/connections',
} satisfies Tool
