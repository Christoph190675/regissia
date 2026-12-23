export type ApiResult =
  | 'ok'
  | 'invalid_request'
  | 'invalid_link'
  | 'password_leaked'
  | 'invalid_credentials'
  | 'email_not_verified'
  | 'sign_in_blocked'
  | 'too_many_requests'
  | 'unavailable'

const known = new Set<string>([
  'invalid_request',
  'invalid_link',
  'password_leaked',
  'invalid_credentials',
  'email_not_verified',
  'sign_in_blocked',
  'too_many_requests',
])

/** Envoie une demande au backend. Ne lève jamais d'erreur : une panne donne « unavailable ». */
export async function postAccount(action: string, body: object): Promise<ApiResult> {
  try {
    const response = await fetch(`/api/account/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (response.ok) return 'ok'
    const { status } = (await response.json()) as { status?: string }
    return status && known.has(status) ? (status as ApiResult) : 'unavailable'
  } catch {
    return 'unavailable'
  }
}

export const TOO_MANY_REQUESTS = 'Trop de demandes en peu de temps. Réessayez un peu plus tard.'
export const UNAVAILABLE = 'Le service ne répond pas pour le moment. Réessayez dans quelques minutes.'

export const looksLikeEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
