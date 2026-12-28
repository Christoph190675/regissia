import { useCallback, useEffect, useRef, useState } from 'react'
import { request } from './api.ts'
import { useOrganization, useSession, type Organization } from './session.tsx'

/**
 * Charge les données d'une page pour l'organisation affichée, et les recharge
 * quand elle change. `load` renvoie aussi ce qu'il a lu. Les données d'une autre organisation ne sont jamais rendues.
 */
export function useListing<T>(url: string) {
  const { reload } = useSession()
  const { id } = useOrganization()
  const [data, setData] = useState<T & { organization: Organization }>()
  const [failed, setFailed] = useState(false)
  const [missing, setMissing] = useState(false)
  const latest = useRef(0)

  const load = useCallback(async () => {
    // Seule la dernière demande compte : une réponse lente ne remplace pas une plus récente.
    const current = ++latest.current
    try {
      const response = await request(url)
      const body = response.ok ? await response.json() : undefined
      if (current !== latest.current) return undefined
      setMissing(response.status === 404)
      // Session fermée, droit retiré ou organisation disparue : la page change d'elle-même.
      if ([401, 403, 404].includes(response.status)) return void (await reload())
      if (body) setData(body)
      setFailed(!body)
      return body as T | undefined
    } catch {
      if (current === latest.current) setFailed(true)
    }
    return undefined
  }, [reload, url])

  useEffect(() => {
    void load()
  }, [load, id])

  return { data: data?.organization.id === id ? data : undefined, failed, missing, load }
}

const plain = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()

/** Recherche sans tenir compte des accents ni des majuscules. */
export const matches = (text: string, search: string) => plain(text).includes(plain(search.trim()))
