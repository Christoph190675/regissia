import { useState } from 'react'
import { request, UNAVAILABLE } from '../api.ts'
import { ensureDirectory, explainFolder, storeFiles, StoreError } from '../folders/local.ts'
import type { Folder } from '../folders/useFolder.ts'
import type { Run, RunFile } from './RunPanel.tsx'
import type { Notice } from './SubmitForm.tsx'

type StoreRunProps = { run: Run; outputs: RunFile[]; assistantName: string; folder: Folder }

const KEPT = 'Le résultat reste disponible ici.'

/** Range la réponse et les fichiers dans le dossier de l'espace, sous le nom de l'assistant. */
export function StoreRun({ run, outputs, assistantName, folder }: StoreRunProps) {
  const [storing, setStoring] = useState(false)
  const [notice, setNotice] = useState<Notice>()
  if (folder.state.status !== 'ready' && folder.state.status !== 'locked') {
    // Le dossier a disparu pendant le rangement : le message explique pourquoi le bouton n'est plus là.
    return notice && !notice.ok ? <div role="status"><p className="notice notice-error">{notice.text}</p></div> : null
  }

  async function store(): Promise<Notice> {
    const state = await folder.open()
    if (state.status === 'locked') return { ok: false, text: `Le navigateur n’a pas reçu votre accord. ${KEPT}` }
    if (state.status !== 'ready') return { ok: false, text: `Le dossier de l’espace est introuvable. ${KEPT}` }
    // Tout est reçu avant d'écrire : une panne du service ne laisse pas un rangement à moitié fait.
    const day = new Date(run.createdAt).toLocaleDateString('sv-SE')
    const files = run.answer ? [{ name: `Réponse du ${day}.txt`, content: new Blob([run.answer]) }] : []
    for (const { id, name } of outputs) {
      const response = await request(`/api/runs/${run.id}/files/${id}`).catch(() => undefined)
      const content = response?.ok && (await response.blob().catch(() => undefined))
      if (!content) return { ok: false, text: `${UNAVAILABLE} Rien n’a été rangé.` }
      files.push({ name, content })
    }
    const target = await ensureDirectory(state.directory, assistantName)
    const saved = await storeFiles(target, files)
    return { ok: true, text: `Rangé dans « ${[...state.path, target.name].join(' / ')} » : ${saved.join(', ')}.` }
  }

  async function submit() {
    if (storing) return
    setStoring(true)
    setNotice(undefined)
    setNotice(await store().catch((error: unknown) => ({ ok: false, text: explainFailure(error) })))
    setStoring(false)
  }

  return (
    <div className="store-run">
      <button type="button" className="link-button" aria-disabled={storing} onClick={() => void submit()}>
        {storing ? 'Rangement…' : 'Ranger dans le dossier'}
      </button>
      <div role="status">
        {notice && <p className={notice.ok ? 'notice' : 'notice notice-error'}>{notice.text}</p>}
      </div>
    </div>
  )
}

function explainFailure(error: unknown): string {
  const details =
    error instanceof StoreError
      ? [
          `« ${error.failed} » n’a pas été rangé : un fichier vide peut rester à ce nom.`,
          ...(error.saved.length > 0 ? [`Déjà rangé : ${error.saved.join(', ')}.`] : []),
        ]
      : []
  return [explainFolder(error), ...details, KEPT].join(' ')
}
