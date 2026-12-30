import type { Component } from '../../../src/providers/provider.ts'

/** IA fictive : la fournir n'a demandé que ce fichier. */
export default {
  id: 'fictive',
  app: 'Fictive',
  company: 'Société Fictive',
  icon: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
  keyUrl: 'https://fictive.test/cles',
  notice: 'Fictive ne répond que par oui.',
  keepsAssistants: false,
  usesTools: (model) => model !== 'fictive-sans-outils',
  open: () => ({
    listModels: async () => [
      { id: 'fictive-1', label: 'Fictive 1' },
      { id: 'fictive-sans-outils', label: 'Fictive sans outils' },
    ],
    run: async ({ skill, request }) => ({
      answer: `Oui à « ${request} » pour ${skill.name}`,
      files: [{ name: 'consignes.md', content: Buffer.from(skill.files.map(({ content }) => content).join('\n')) }],
      filesSkipped: 0,
    }),
  }),
} satisfies Component
