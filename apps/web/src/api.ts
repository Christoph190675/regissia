export type ApiResult =
  | 'ok'
  | 'invalid_request'
  | 'invalid_link'
  | 'password_leaked'
  | 'organization_reserved'
  | 'invalid_credentials'
  | 'email_not_verified'
  | 'sign_in_blocked'
  | 'signed_out'
  | 'forbidden'
  | 'last_admin'
  | 'already_member'
  | 'account_exists'
  | 'not_found'
  | 'name_taken'
  | 'not_empty'
  | 'too_deep'
  | 'too_many_workspaces'
  | 'invalid_move'
  | 'missing_answer'
  | 'too_many_requests'
  | 'unavailable'

const known = new Set<string>([
  'invalid_request',
  'invalid_link',
  'password_leaked',
  'organization_reserved',
  'invalid_credentials',
  'email_not_verified',
  'sign_in_blocked',
  'signed_out',
  'forbidden',
  'last_admin',
  'already_member',
  'account_exists',
  'not_found',
  'name_taken',
  'not_empty',
  'too_deep',
  'too_many_workspaces',
  'invalid_move',
  'missing_answer',
  'too_many_requests',
])

// Organisation choisie par un SUPER_ADMIN, gardée jusqu'à la fermeture de l'onglet.
const CHOICE = 'organisation'
export const chosenOrganization = () => sessionStorage.getItem(CHOICE)
export function chooseOrganization(id: string | null) {
  if (id) sessionStorage.setItem(CHOICE, id)
  else sessionStorage.removeItem(CHOICE)
}

/** Ajoute l'organisation choisie à la demande. Le backend vérifie que la personne en a le droit. */
export function request(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  const organizationId = chosenOrganization()
  if (organizationId) headers.set('x-organization-id', organizationId)
  return fetch(url, { ...init, headers })
}

export const postAccount = (action: string, body: object) =>
  send('POST', `/api/account/${action}`, body)

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

/** Envoie une demande au backend. Ne lève jamais d'erreur : une panne donne « unavailable ». */
export const send = async (method: Method, url: string, body?: object): Promise<ApiResult> =>
  (await ask(method, url, body)).result

/** Comme `send`, avec les données reçues quand la demande a réussi. */
export async function ask<T>(
  method: Method,
  url: string,
  body?: object,
): Promise<{ result: 'ok'; data: T } | { result: Exclude<ApiResult, 'ok'> }> {
  try {
    const response = await request(url, {
      method,
      ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    })
    const data = await response.json()
    if (response.ok) return { result: 'ok', data }
    return { result: known.has(data.status) ? data.status : 'unavailable' }
  } catch {
    return { result: 'unavailable' }
  }
}

export const UNAVAILABLE = 'Le service ne répond pas pour le moment. Réessayez dans quelques minutes.'
export const INVALID_EMAIL = 'Indiquez une adresse e-mail complète, comme camille@exemple.fr.'

/** Message pour les refus qui ne concernent pas un champ précis. */
export function failureText(result: ApiResult): string {
  switch (result) {
    case 'too_many_requests':
      return 'Trop de demandes en peu de temps. Réessayez un peu plus tard.'
    case 'sign_in_blocked':
      return 'Trop d’essais. Réessayez dans 15 minutes.'
    case 'forbidden':
      return 'Vous n’avez pas le droit de faire cette action.'
    case 'last_admin':
      return 'Une organisation doit garder au moins un administrateur. Nommez-en d’abord un autre.'
    case 'not_found':
      return 'Ce compte n’existe plus.'
    case 'invalid_request':
      return 'Une information n’a pas été acceptée. Vérifiez votre saisie.'
    default:
      return UNAVAILABLE
  }
}

export const looksLikeEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
