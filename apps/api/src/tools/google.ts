import type { Tool } from './tool.ts'

const SCOPE = 'https://www.googleapis.com/auth/'

/** Ce que les quatre outils de Google ont en commun. Les autorisations sont demandées outil par outil. */
export const google = (scopes: string[]) =>
  ({
    company: 'Google',
    manageUrl: 'https://myaccount.google.com/connections',
    access: {
      kind: 'settings',
      client: 'google',
      scopes: scopes.map((scope) => SCOPE + scope),
      server: {
        issuer: 'https://accounts.google.com',
        authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
        token_endpoint: 'https://oauth2.googleapis.com/token',
        revocation_endpoint: 'https://oauth2.googleapis.com/revoke',
        response_types_supported: ['code'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['client_secret_post'],
      },
      // Sans ces deux paramètres, Google ne donne pas de quoi renouveler l'accès.
      parameters: { access_type: 'offline', prompt: 'consent' },
    },
  }) satisfies Partial<Tool>

type About = { user?: { emailAddress?: unknown } }
/** Adresse du compte, lue dans Drive : ses autorisations servent aussi à Sheets. */
export const driveAccount = {
  url: 'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)',
  read: (body: unknown) => (body as About).user?.emailAddress,
}
