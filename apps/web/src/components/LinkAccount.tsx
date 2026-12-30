import { linkAddress } from '../tools.ts'

type LinkAccountProps = { tool: string; name: string; again?: boolean }

/**
 * `rel="opener"` transmet au nouvel onglet l'organisation choisie par un SUPER_ADMIN. La page ouverte est
 * à Regissia, et se détache de celle-ci avant d'aller vers l'application.
 */
export function LinkAccount({ tool, name, again = false }: LinkAccountProps) {
  return (
    <a href={linkAddress(tool)} target="_blank" rel="opener">
      {again ? 'Relier de nouveau' : 'Relier'} mon compte {name} (nouvel onglet)
    </a>
  )
}
