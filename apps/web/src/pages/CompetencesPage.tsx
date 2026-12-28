import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ask, UNAVAILABLE } from '../api.ts'
import { competenceAddress, TO_COMPLETE, type CompetenceTexts, type ListedCompetence } from '../competences.ts'
import { CompetenceWizard } from '../components/CompetenceWizard.tsx'
import { Field } from '../components/Field.tsx'
import { PageCard } from '../components/PageCard.tsx'
import { matches, useListing } from '../listing.ts'
import { useOrganization, useUser } from '../session.tsx'

export function CompetencesPage() {
  const organization = useOrganization()
  const { data, failed } = useListing<{ competences: ListedCompetence[] }>('/api/competences')
  return (
    <PageCard title="Compétences" full>
      <p className="space-description">
        Une compétence décrit un savoir-faire : quand s’en servir, et comment. Tous les assistants de votre organisation
        peuvent la partager.
      </p>
      {/* Changer d'organisation referme le formulaire ouvert sur l'ancienne. */}
      {data && <Competences key={organization.id} competences={data.competences} />}
      {!data && <p role={failed ? 'alert' : 'status'}>{failed ? UNAVAILABLE : 'Chargement…'}</p>}
    </PageCard>
  )
}

function Competences({ competences }: { competences: ListedCompetence[] }) {
  const { claims } = useUser()
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState('')
  const found = competences.filter(({ name }) => matches(name, search))

  async function create(texts: CompetenceTexts) {
    const answer = await ask<{ id: string }>('POST', '/api/competences', texts)
    if (answer.result !== 'ok') return answer.result
    await navigate(competenceAddress(answer.data.id), { state: { created: true } })
    return undefined
  }

  /** Le bouton d'ouverture avait disparu : le clavier reprend au titre. */
  function cancel() {
    setCreating(false)
    document.querySelector<HTMLElement>('h1')?.focus()
  }

  if (creating) {
    return (
      <div className="space-form">
        <CompetenceWizard
          title="Nouvelle compétence"
          submitLabel="Créer la compétence"
          main
          onSubmit={create}
          onCancel={cancel}
        />
      </div>
    )
  }
  return (
    <>
      <div className="after-form">
        {competences.length === 0 && <p>Aucune compétence pour l’instant.</p>}
        {claims.includes('ASSISTANT:CREATE') && (
          <button type="button" className="button" onClick={() => setCreating(true)}>
            Créer une compétence
          </button>
        )}
      </div>
      {competences.length > 0 && (
        <>
          <div className="competence-search">
            <Field label="Chercher par nom" type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          <p role="status">{found.length === 0 && 'Aucune compétence ne porte ce nom.'}</p>
          <ul className="connectors" aria-label="Compétences">
            {found.map(({ id, name, description, complete, assistants }) => (
              <li key={id} className="connector">
                <h2>
                  <Link to={competenceAddress(id)}>{name}</Link>
                  {!complete && <span className="badge">{TO_COMPLETE}</span>}
                </h2>
                <p>{description}</p>
                <p className="hint">{describeUse(assistants)}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

function describeUse(assistants: number) {
  if (assistants === 0) return 'Aucun assistant ne l’utilise.'
  return assistants === 1 ? 'Un assistant l’utilise.' : `${assistants} assistants l’utilisent.`
}
