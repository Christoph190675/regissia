import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { download, send, UNAVAILABLE } from '../api.ts'
import { assistantAddress } from '../assistants.ts'
import {
  competenceQuestions,
  explainCompetence,
  TO_COMPLETE,
  type Competence,
  type CompetenceField,
  type CompetenceTexts,
} from '../competences.ts'
import { CompetenceWizard } from '../components/CompetenceWizard.tsx'
import { ImportGuides } from '../components/ImportGuides.tsx'
import { PageCard } from '../components/PageCard.tsx'
import { Panel } from '../components/Panel.tsx'
import { SubmitForm, type Notice } from '../components/SubmitForm.tsx'
import { TextArea } from '../components/TextArea.tsx'
import { useListing } from '../listing.ts'
import { useOrganization, useUser } from '../session.tsx'

const LIST = '/competences'

export function CompetencePage() {
  const { id } = useParams()
  const organization = useOrganization()
  // Changer d'organisation ou de compétence referme les formulaires ouverts.
  return <LoadedCompetence key={`${organization.id} ${id}`} id={id!} />
}

function LoadedCompetence({ id }: { id: string }) {
  const { data, failed, missing, load } = useListing<{ competence: Competence }>(`/api/competences/${id}`)
  if (missing || !data) {
    return (
      <PageCard title={missing ? 'Compétence introuvable' : 'Compétence'}>
        <p role={failed ? 'alert' : 'status'}>
          {missing
            ? 'Elle a peut-être été supprimée, ou se trouve dans une autre organisation.'
            : failed
              ? UNAVAILABLE
              : 'Chargement…'}
        </p>
        {missing && <Link to={LIST}>Revenir aux compétences</Link>}
      </PageCard>
    )
  }
  return <CompetenceDetails competence={data.competence} load={load} />
}

type CompetenceDetailsProps = { competence: Competence; load: () => Promise<unknown> }

function CompetenceDetails({ competence, load }: CompetenceDetailsProps) {
  const { claims } = useUser()
  const navigate = useNavigate()
  const created = (useLocation().state as { created?: boolean } | null)?.created
  const [opened, setOpened] = useState<'edit' | 'delete'>()
  const [notice, setNotice] = useState<Notice | undefined>(
    created ? { ok: true, text: `La compétence « ${competence.name} » est créée.` } : undefined,
  )
  const { id, name, complete, assistants } = competence

  function open(next: 'edit' | 'delete' | undefined) {
    setNotice(undefined)
    setOpened(next)
  }

  /** Referme le formulaire. Son bouton d'ouverture a disparu : le clavier reprend au titre. */
  function close() {
    open(undefined)
    document.querySelector<HTMLElement>('h1')?.focus()
  }

  async function edit(texts: CompetenceTexts) {
    // Seul ce qui change est envoyé, pour ne pas annuler la modification d'un collègue.
    const change = Object.fromEntries(
      Object.entries(texts).filter(([field, text]) => text !== competence[field as CompetenceField]),
    )
    if (Object.keys(change).length > 0) {
      const result = await send('PATCH', `/api/competences/${id}`, change)
      if (result !== 'ok') return result
      await load()
    }
    close()
    setNotice({ ok: true, text: 'La compétence est modifiée.' })
    return undefined
  }

  async function remove(): Promise<Notice | undefined> {
    const result = await send('DELETE', `/api/competences/${id}`)
    if (result !== 'ok' && result !== 'not_found') return { ok: false, text: explainCompetence(result) }
    await navigate(LIST, { replace: true })
    return undefined
  }

  const names = assistants.map((assistant) => `${assistant.name} (${assistant.workspace.name})`).join(', ')
  return (
    <PageCard title={name} full>
      <nav className="back" aria-label="Liste des compétences">
        <Link to={LIST}>← Compétences</Link>
      </nav>
      <div role="status">
        {notice && <p className={notice.ok ? 'notice' : 'notice notice-error'}>{notice.text}</p>}
      </div>
      {!complete && (
        <p className="notice notice-warning">
          Cette compétence vient de l’ancienne mission d’un assistant. Elle fonctionne déjà. Vous compléterez les rubriques
          vides à sa prochaine modification.
        </p>
      )}
      {!opened && (
        <div className="panel-links">
          {claims.includes('ASSISTANT:WRITE') && (
            <button type="button" className="link-button" onClick={() => open('edit')}>
              Modifier la compétence
            </button>
          )}
          {claims.includes('ASSISTANT:DELETE') && (
            <button type="button" className="link-button" onClick={() => open('delete')}>
              Supprimer la compétence
            </button>
          )}
        </div>
      )}
      {opened && (
        <div className="space-form">
          {opened === 'edit' ? (
            <CompetenceWizard
              title="Modifier la compétence"
              submitLabel="Enregistrer"
              main
              current={textsOf(competence)}
              warning={
                names && (
                  <p className="notice notice-warning">
                    Ce changement concerne : {names}. Un assistant déjà envoyé à son IA sera à renvoyer.
                  </p>
                )
              }
              onSubmit={edit}
              onCancel={close}
            />
          ) : (
            <Panel title="Supprimer la compétence" main onCancel={close}>
              <SubmitForm submitLabel="Supprimer définitivement" sendingLabel="Suppression…" danger onSubmit={remove}>
                {/* Le clavier arrive sur la question, pas sur le bouton qui supprime. */}
                <p tabIndex={-1}>
                  Supprimer cette compétence ? Vous ne pourrez pas revenir en arrière. Les copies déjà envoyées ou
                  importées dans une IA y resteront.
                </p>
                {names && <p>Ces assistants la perdront : {names}.</p>}
              </SubmitForm>
            </Panel>
          )}
        </div>
      )}
      <div className="assistant-page">
        <section aria-labelledby="consignes">
          <h2 id="consignes" className="visually-hidden">
            Ses consignes
          </h2>
          <dl className="competence-text">
            {competenceQuestions.map((question) => (
              <div key={question.name}>
                <dt>{question.title}</dt>
                <dd>{competence[question.name] || <span className="hint">{TO_COMPLETE}</span>}</dd>
              </div>
            ))}
          </dl>
        </section>
        <div className="assistant-side">
          <section aria-labelledby="assistants">
            <h2 id="assistants">Ses assistants</h2>
            {assistants.length === 0 && <p>Aucun assistant ne l’utilise pour l’instant.</p>}
            <ul className="competence-links">
              {assistants.map((assistant) => (
                <li key={assistant.id}>
                  <Link to={assistantAddress(assistant.workspace.id, assistant.id)}>{assistant.name}</Link>
                  <span className="hint block">{assistant.workspace.name}</span>
                </li>
              ))}
            </ul>
          </section>
          {claims.includes('ASSISTANT:EXPORT') && <Export competence={competence} />}
        </div>
      </div>
    </PageCard>
  )
}

const textsOf = ({ name, description, activity, audience, checks, limits }: Competence): CompetenceTexts => ({
  name,
  description,
  activity,
  audience,
  checks,
  limits,
})

/** Fichier pour les IA qui importent des skills, et texte à coller pour les autres. */
function Export({ competence: { id, text } }: { competence: Competence }) {
  const [notice, setNotice] = useState<Notice>()
  const [byHand, setByHand] = useState(false)

  async function start() {
    setNotice(undefined)
    const result = await download(`/api/competences/${id}/skill`, 'competence.zip')
    setNotice(
      result === 'ok'
        ? { ok: true, text: 'Le fichier est téléchargé. Suivez les étapes de votre IA ci-dessous.' }
        : { ok: false, text: explainCompetence(result) },
    )
  }

  async function copy() {
    setNotice(undefined)
    try {
      await navigator.clipboard.writeText(text)
      setByHand(false)
      setNotice({ ok: true, text: 'Le texte est copié. Collez-le au début d’une conversation avec votre IA.' })
    } catch {
      setByHand(true)
      setNotice({ ok: false, text: 'Votre navigateur refuse la copie. Sélectionnez le texte ci-dessous et copiez-le.' })
    }
  }

  return (
    <section className="section" aria-labelledby="export">
      <h2 id="export">L’utiliser dans votre IA</h2>
      <p>Téléchargez le fichier, puis ajoutez-le à votre IA, sans le décompresser.</p>
      <button type="button" className="button button-wide" onClick={() => void start()}>
        Télécharger la compétence
      </button>
      <p className="after-form">Votre IA ne propose pas d’ajouter un fichier de ce type ? Collez-lui le texte.</p>
      <button type="button" className="button button-wide button-light" onClick={() => void copy()}>
        Copier le texte
      </button>
      <div role="status">
        {notice && <p className={notice.ok ? 'notice' : 'notice notice-error'}>{notice.text}</p>}
      </div>
      {byHand && <TextArea label="Texte à copier" hint="Les mêmes consignes que dans le fichier." rows={8} value={text} onChange={() => {}} />}
      <ImportGuides />
    </section>
  )
}
