import { driveAccount, google } from '../google.ts'
import { readIcon, type Tool } from '../tool.ts'

export default {
  ...google(['drive.readonly', 'drive.file', 'spreadsheets.readonly', 'spreadsheets']),
  id: 'google-sheets',
  name: 'Google Sheets',
  icon: readIcon(import.meta.url),
  summary: 'Lire vos tableaux, en créer et en modifier les cellules.',
  url: 'https://sheetsmcp.googleapis.com/mcp/v1self',
  reads: ['get_spreadsheet', 'get_values'],
  account: driveAccount,
} satisfies Tool
