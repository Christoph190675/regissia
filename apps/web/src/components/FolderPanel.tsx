import { useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ensureDirectory, explainFolder, pickDirectory, readFolders, type Directory, type FolderState } from '../folders/local.ts'
import { safeName } from '../folders/names.ts'
import type { Folder } from '../folders/useFolder.ts'
import { useUser } from '../session.tsx'
import type { Space } from '../tree.ts'
import { InfoTip } from './InfoTip.tsx'
import type { Notice } from './SubmitForm.tsx'
import { SubfolderImport, type CreateSpaces } from './SubfolderImport.tsx'

type FolderPanelProps = {
  folder: Folder
  /** De l'espace de premier niveau à celui affiché. */
  path: Space[]
  onCreateSpaces: CreateSpaces
}

/** Dossier de l'ordinateur associé à l'espace affiché. */
export function FolderPanel({ folder, path, onCreateSpaces }: FolderPanelProps) {
  const { state } = folder
  const { claims } = useUser()
  const canCreate = claims.includes('WORKSPACE:CREATE')
  // Sans ce droit, les assistants n'apparaissent nulle part : les textes n'en parlent pas.
  const seesAssistants = claims.includes('ASSISTANT:READ')
  const [importing, setImporting] = useState(false)
  const [notice, setNotice] = useState<Notice>()
  const [busy, setBusy] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  const top = path[0]!
  const space = path.at(-1)!
  const isTop = path.length === 1

  /** Une action à la fois. Son bouton peut disparaître : le clavier reprend au titre. */
  async function act(action: () => Promise<Notice | undefined>) {
    if (busy) return
    setBusy(true)
    setNotice(undefined)
    try {
      setNotice(await action())
    } catch (error) {
      setNotice({ ok: false, text: explainFolder(error) })
      await folder.refresh()
    }
    setBusy(false)
    title.current?.focus()
  }

  const associate = () =>
    act(async () => {
      const chosen = await pickDirectory()
      if (!chosen) return undefined
      await folder.link(chosen)
      const folders = await readFolders(chosen)
      setImporting(canCreate && folders.length > 0)
      return { ok: true, text: `Le dossier « ${chosen.name} » est associé à cet espace.` }
    })

  const dissociate = () =>
    act(async () => {
      setImporting(false)
      await folder.unlink()
      return { ok: true, text: 'Le dossier n’est plus associé. Il est toujours sur votre ordinateur, avec ses fichiers.' }
    })

  const unlock = () =>
    act(async () => {
      const { status } = await folder.open()
      return status === 'locked' ? { ok: false, text: 'Le navigateur n’a pas reçu votre accord.' } : undefined
    })

  const adopt = (target: Space, find: () => Promise<Directory>) =>
    act(async () => {
      const { name } = await find()
      await folder.linkChild(target.id, name)
      await folder.refresh()
      return { ok: true, text: `L’espace « ${target.name} » utilise le dossier « ${name} ».` }
    })

  const action = (label: string, onClick: () => unknown) => (
    <button type="button" className="link-button" aria-disabled={busy} onClick={() => void onClick()}>
      {label}
    </button>
  )
  const change = isTop ? (
    <>
      {action('Changer de dossier', associate)}
      {action('Dissocier', dissociate)}
    </>
  ) : (
    <span className="hint">
      Il se change dans l’espace <Link to={`/espaces/${top.id}`}>{top.name}</Link>.
    </span>
  )

  function render(state: FolderState): ReactNode {
    switch (state.status) {
      case 'loading':
        return <p role="status">Chargement…</p>
      case 'unsupported':
        return (
          <p>
            Ce navigateur ne permet pas d’associer un dossier de votre appareil. Sur ordinateur, Chrome et Edge le
            permettent. Ici, {seesAssistants ? 'vous pouvez toujours joindre vos fichiers et télécharger les résultats de vos assistants.' : 'vos espaces fonctionnent sans dossier.'}
          </p>
        )
      case 'none':
        if (!isTop) {
          return (
            <p>
              Associez d’abord un dossier à l’espace <Link to={`/espaces/${top.id}`}>{top.name}</Link> : celui-ci
              utilisera un de ses sous-dossiers.
            </p>
          )
        }
        return (
          <>
            <p>
              Associez un dossier de cet ordinateur : ses sous-dossiers pourront devenir des sous-espaces, et chaque
              nouveau sous-espace y aura son dossier.
              {seesAssistants && ' Vous y choisirez aussi les fichiers à confier à vos assistants, et y rangerez leurs résultats.'}
            </p>
            <p className="hint">
              Aucun fichier n’est envoyé sans que vous l’ayez choisi, et aucun n’est modifié ni supprimé. Vos collègues
              ne voient pas votre dossier : chacun associe le sien.
            </p>
            <div className="panel-links">
              <button type="button" className="button" aria-disabled={busy} onClick={() => void associate()}>
                Associer un dossier
              </button>
            </div>
          </>
        )
      case 'locked':
        return (
          <>
            <p>
              Dossier <strong>{state.name}</strong>. Le navigateur attend à nouveau votre accord pour l’utiliser.
            </p>
            <div className="panel-links">
              {action('Donner mon accord', unlock)}
              {change}
            </div>
          </>
        )
      case 'missing':
        return (
          <>
            <p className="notice notice-warning">
              Le dossier « {state.name} » est introuvable. Il a pu être renommé, déplacé ou supprimé, ou se trouve sur un
              disque débranché.
            </p>
            <div className="panel-links">
              {action('Vérifier à nouveau', () => act(async () => void (await folder.refresh())))}
              {change}
            </div>
          </>
        )
      case 'unlinked':
        return <Unlinked key={state.space.id} state={state} busy={busy} onAdopt={adopt} />
      case 'ready':
        return (
          <>
            <p>
              Sur cet ordinateur : <strong className="folder-path">{state.path.join(' / ')}</strong>
            </p>
            {importing ? (
              <SubfolderImport
                key={space.id}
                directory={state.directory}
                space={space}
                depth={path.length}
                folder={folder}
                onCreateSpaces={onCreateSpaces}
                onClose={(result) => {
                  setImporting(false)
                  setNotice(result)
                  title.current?.focus()
                }}
              />
            ) : (
              <div className="panel-links">
                {canCreate &&
                  action('Voir les nouveaux sous-dossiers', () => {
                    setNotice(undefined)
                    setImporting(true)
                  })}
                {change}
              </div>
            )}
          </>
        )
    }
  }

  return (
    <section className="context" aria-labelledby="dossier">
      <div className="with-info">
        <h3 id="dossier" ref={title} tabIndex={-1}>
          Dossier
        </h3>
        {state.status !== 'unsupported' && (
          <InfoTip label="Où restent vos fichiers ?">
            <p>
              Votre dossier reste sur cet ordinateur. C’est votre navigateur qui y accède, avec votre accord.
              Regissia ne connaît ni son emplacement, ni la liste de vos fichiers.
            </p>
            {seesAssistants && (
              <p>
                Seuls les fichiers que vous choisissez pour lancer un assistant sont envoyés à Regissia et à l’IA. Ils
                sont conservés avec le résultat, et visibles des membres qui peuvent consulter cet assistant.
              </p>
            )}
            <p>
              Chaque membre associe son propre dossier, sur chaque ordinateur et dans chaque navigateur qu’il utilise.
              Les fichiers de votre dossier ne sont donc pas partagés avec vos collègues.
            </p>
            <p>
              Les noms des sous-dossiers repris comme sous-espaces sont aussi enregistrés, et visibles des
              membres de votre organisation.
            </p>
          </InfoTip>
        )}
      </div>
      <div role="status">
        {notice && <p className={notice.ok ? 'notice' : 'notice notice-error'}>{notice.text}</p>}
      </div>
      {render(state)}
    </section>
  )
}

type UnlinkedProps = {
  state: Extract<FolderState, { status: 'unlinked' }>
  busy: boolean
  onAdopt: (space: Space, find: () => Promise<Directory>) => Promise<void>
}

/** Sous-espace sans sous-dossier : le créer, ou en choisir un dans le dossier du parent. */
function Unlinked({ state: { space, parent }, busy, onAdopt }: UnlinkedProps) {
  const id = useId()
  const [folders, setFolders] = useState<Directory[]>()
  const [chosen, setChosen] = useState('')
  const found = folders?.find(({ name }) => name === chosen)

  return (
    <>
      <p>
        L’espace « {space.name} » n’a pas encore de dossier dans « {parent.name} » sur cet ordinateur.
      </p>
      <div className="panel-links">
        <button
          type="button"
          className="link-button"
          aria-disabled={busy}
          onClick={() => void onAdopt(space, () => ensureDirectory(parent, space.name))}
        >
          Créer le dossier « {safeName(space.name)} »
        </button>
        {!folders && (
          <button
            type="button"
            className="link-button"
            onClick={() => void readFolders(parent).then(setFolders, () => setFolders([]))}
          >
            En choisir un autre
          </button>
        )}
      </div>
      {folders?.length === 0 && <p>« {parent.name} » ne contient aucun sous-dossier.</p>}
      {folders && folders.length > 0 && (
        <div className="field folder-choice">
          <label htmlFor={id}>Sous-dossier de « {parent.name} »</label>
          <select id={id} value={chosen} onChange={(event) => setChosen(event.target.value)}>
            <option value="">Choisir…</option>
            {folders.map(({ name }) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          {found && (
            <button type="button" className="button" aria-disabled={busy} onClick={() => void onAdopt(space, async () => found)}>
              Utiliser « {found.name} »
            </button>
          )}
        </div>
      )}
    </>
  )
}
