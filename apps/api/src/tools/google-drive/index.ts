import { driveAccount, google } from '../google.ts'
import { readIcon, type Tool } from '../tool.ts'

export default {
  ...google(['drive.readonly', 'drive.file']),
  id: 'google-drive',
  name: 'Google Drive',
  icon: readIcon(import.meta.url),
  summary: 'Rechercher et lire vos fichiers, et en créer. Aucun partage.',
  url: 'https://drivemcp.googleapis.com/mcp/v1self',
  reads: [
    'download_file_content',
    'get_file_metadata',
    'get_file_permissions',
    'get_shared_drive_metadata',
    'list_file_revisions',
    'list_recent_files',
    'read_file_content',
    'search_files',
  ],
  account: driveAccount,
} satisfies Tool
