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
  | 'too_many_assistants'
  | 'no_connector'
  | 'no_competence'
  | 'unknown_competence'
  | 'too_many_competences'
  | 'not_uploaded'
  | 'outdated'
  | 'upload_running'
  | 'still_running'
  | 'too_large'
  | 'too_many_runs'
  | 'invalid_key'
  | 'unknown_model'
  | 'too_many_connectors'
  | 'unknown_provider'
  | 'unsupported'
  | 'key_to_renew'
  | 'not_needed'
  | 'changed'
  | 'invalid_component'
  | 'too_many_components'
  | 'provider_unavailable'
  | 'too_many_requests'
  | 'unknown_tool'
  | 'not_configured'
  | 'tool_inactive'
  | 'tool_incompatible'
  | 'tool_unavailable'
  | 'not_linked'
  | 'to_relink'
  | 'link_expired'
  | 'access_denied'
  | 'missing_scope'
  | 'already_answered'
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
  'too_many_assistants',
  'no_connector',
  'no_competence',
  'unknown_competence',
  'too_many_competences',
  'not_uploaded',
  'outdated',
  'upload_running',
  'still_running',
  'too_large',
  'too_many_runs',
  'invalid_key',
  'unknown_model',
  'too_many_connectors',
  'unknown_provider',
  'unsupported',
  'key_to_renew',
  'not_needed',
  'changed',
  'invalid_component',
  'too_many_components',
  'provider_unavailable',
  'too_many_requests',
  'unknown_tool',
  'not_configured',
  'tool_inactive',
  'tool_incompatible',
  'tool_unavailable',
  'not_linked',
  'to_relink',
  'link_expired',
  'access_denied',
  'missing_scope',
  'already_answered',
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

/** Envoie une demande au backend, en JSON ou en formulaire s'il y a des fichiers. Ne lève jamais d'erreur : une panne donne « unavailable ». */
export const send = async (method: Method, url: string, body?: object): Promise<ApiResult> =>
  (await ask(method, url, body)).result

/** Refus, avec les précisions du backend : « problem » dit par exemple ce qui manque à un composant, et « tool » l'outil en cause. */
export type Refusal = { result: Exclude<ApiResult, 'ok'>; problem?: string; field?: string; tool?: string }

/** Comme `send`, avec les données reçues quand la demande a réussi. */
export async function ask<T>(
  method: Method,
  url: string,
  body?: object,
): Promise<{ result: 'ok'; data: T } | Refusal> {
  try {
    const response = await request(url, {
      method,
      ...(body instanceof FormData
        ? { body }
        : body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    })
    const data = await response.json()
    if (response.ok) return { result: 'ok', data }
    const { status, problem, field, tool } = data
    return { result: known.has(status) ? status : 'unavailable', problem, field, tool }
  } catch {
    return { result: 'unavailable' }
  }
}

/**
 * Télécharge un fichier. Un simple lien ne suffirait pas : il n'indiquerait pas l'organisation choisie.
 */
export async function download(url: string, name: string): Promise<ApiResult> {
  try {
    const response = await request(url)
    if (!response.ok) {
      const { status } = await response.json()
      return known.has(status) ? status : 'unavailable'
    }
    const address = URL.createObjectURL(await response.blob())
    const link = document.createElement('a')
    link.href = address
    link.download = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1] ?? name
    link.click()
    // Certains navigateurs lisent le fichier un peu après le clic.
    setTimeout(() => URL.revokeObjectURL(address), 60_000)
    return 'ok'
  } catch {
    return 'unavailable'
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
    case 'invalid_key':
      return 'L’IA refuse la clé de ce connecteur. Un administrateur doit la remplacer sur la page « Connecteurs ».'
    case 'unsupported':
      return 'L’IA de ce connecteur n’est plus prise en charge. Choisissez un autre connecteur.'
    case 'key_to_renew':
      return 'La clé de ce connecteur est à ressaisir par un administrateur sur la page « Connecteurs ».'
    case 'provider_unavailable':
      return 'L’IA ne répond pas ou refuse la demande pour le moment. Réessayez dans quelques minutes.'
    default:
      return UNAVAILABLE
  }
}

export const looksLikeEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
