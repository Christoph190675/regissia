import { google } from '../google.ts'
import { readIcon, type Tool } from '../tool.ts'

export default {
  ...google(['calendar.calendarlist.readonly', 'calendar.events.freebusy', 'calendar.events.readonly', 'calendar.events']),
  id: 'google-agenda',
  name: 'Google Agenda',
  icon: readIcon(import.meta.url),
  summary: 'Lire vos agendas, trouver un créneau, créer et modifier des événements.',
  url: 'https://calendarmcp.googleapis.com/mcp/v1self',
  reads: ['get_event', 'list_calendars', 'list_events', 'search_events', 'suggest_time'],
  account: {
    url: 'https://www.googleapis.com/calendar/v3/users/me/calendarList/primary',
    read: (body) => (body as { id?: unknown }).id,
  },
} satisfies Tool
