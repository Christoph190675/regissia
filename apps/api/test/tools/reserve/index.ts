import type { Tool } from '../../../src/tools/tool.ts'

/** Outil fictif, réservé à une IA. Il répond avec la fausse application de Notion. */
export default {
  id: 'reserve',
  name: 'Réservé',
  company: 'Société Fictive',
  icon: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
  summary: 'Ne marche qu’avec Claude.',
  url: 'https://mcp.notion.com/mcp',
  reads: ['notion-search'],
  access: { kind: 'registration' },
  manageUrl: 'https://fictive.test/acces',
  onlyWith: ['anthropic'],
} satisfies Tool
