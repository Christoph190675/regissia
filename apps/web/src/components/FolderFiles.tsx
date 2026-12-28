import { useState } from 'react'
import { Link } from 'react-router'
import { explainFolder } from '../folders/local.ts'
import type { Folder } from '../folders/useFolder.ts'
import { FilePicker, PickedFiles, type PickedFile } from './FilePicker.tsx'

type FolderFilesProps = {
  folder: Folder
  space: { id: string; name: string }
  picked: PickedFile[]
  onChange: (picked: PickedFile[]) => void
}

/** Fichiers du dossier de l'espace à confier à l'assistant, ou ce qu'il faut faire pour y avoir accès. */
export function FolderFiles({ folder, space, picked, onChange }: FolderFilesProps) {
  const { state } = folder
  return (
    <div className="file-picker">
      {state.status === 'ready' && <FilePicker directory={state.directory} picked={picked} onChange={onChange} />}
      {state.status === 'locked' && <Unlock folder={folder} name={state.name} />}
      <FolderHint folder={folder} space={space} />
      <PickedFiles picked={picked} onChange={onChange} />
    </div>
  )
}

/** Redemande l'accord du navigateur sans quitter l'assistant. */
function Unlock({ folder, name }: { folder: Folder; name: string }) {
  const [problem, setProblem] = useState<string>()

  async function unlock() {
    setProblem(undefined)
    try {
      const { status } = await folder.open()
      if (status === 'locked') setProblem('Le navigateur n’a pas reçu votre accord. Vous pouvez joindre vos fichiers ci-dessus.')
    } catch (error) {
      setProblem(explainFolder(error))
    }
  }

  return (
    <>
      <button type="button" className="link-button" onClick={() => void unlock()}>
        Donner accès au dossier « {name} »
      </button>
      <div role="status">{problem && <p className="notice notice-error">{problem}</p>}</div>
    </>
  )
}

/** Pourquoi le dossier de l'espace ne sert pas encore, avec le lien pour y remédier. */
export function FolderHint({ folder: { state }, space }: Pick<FolderFilesProps, 'folder' | 'space'>) {
  const link = <Link to={`/espaces/${space.id}`}>{space.name}</Link>
  switch (state.status) {
    case 'none':
      return (
        <p className="hint">
          Associez un dossier de cet ordinateur à l’espace {link} : vous y choisirez vos fichiers et y rangerez les
          résultats.
        </p>
      )
    case 'missing':
      return (
        <p className="hint">
          Le dossier « {state.name} » est introuvable. Ouvrez l’espace {link} pour le retrouver ou en choisir un autre.
        </p>
      )
    case 'unlinked':
      return (
        <p className="hint">
          L’espace « {state.space.name} » n’a pas encore de dossier sur cet ordinateur. Ouvrez l’espace {link} pour en
          choisir un.
        </p>
      )
    default:
      return null
  }
}
