import { useState } from 'react'
import { ask, UNAVAILABLE } from '../api.ts'
import { MAX_COMPETENCES, TO_COMPLETE, type Competence, type ListedCompetence } from '../competences.ts'
import { matches } from '../listing.ts'
import { Field } from './Field.tsx'

type CompetencePickerProps = {
  /** Compétences de l'organisation, ou rien tant qu'elles sont inconnues. */
  competences: ListedCompetence[] | undefined
  failed: boolean
  chosen: string[]
  onChange: (ids: string[]) => void
  /** Absent sans le droit de créer. */
  onCreate: (() => void) | undefined
}

/** Compétences à cocher pour un assistant, avec leurs consignes à lire avant de choisir. */
export function CompetencePicker({ competences, failed, chosen, onChange, onCreate }: CompetencePickerProps) {
  const [search, setSearch] = useState('')
  if (!competences) return <p role={failed ? 'alert' : 'status'}>{failed ? UNAVAILABLE : 'Chargement des compétences…'}</p>
  const full = chosen.length >= MAX_COMPETENCES
  const found = competences.filter(({ name }) => matches(name, search))
  return (
    <>
      <p tabIndex={-1}>
        Cochez ce que cet assistant doit savoir faire. L’IA choisira la bonne compétence selon votre demande.
      </p>
      {competences.length === 0 && (
        <p>
          Votre organisation n’a pas encore de compétence.{' '}
          {onCreate ? 'Créez la première ici.' : 'Une personne qui peut créer des assistants peut en ajouter une.'}
        </p>
      )}
      {competences.length > 0 && (
        <>
          <Field label="Chercher une compétence par son nom" type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
          <p role="status" className="hint">
            {describeChoice(chosen.length)}
            {full && ' Vous avez atteint le maximum : décochez-en une pour en choisir une autre.'}
            {found.length === 0 && ' Aucune compétence ne porte ce nom.'}
          </p>
          <ul className="competence-choices" aria-label="Compétences">
            {found.map(({ id, name, description, complete }) => {
              const checked = chosen.includes(id)
              return (
                <li key={id}>
                  <label className="claim">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={full && !checked}
                      onChange={() => onChange(checked ? chosen.filter((one) => one !== id) : [...chosen, id])}
                    />
                    <span>
                      <strong>{name}</strong>
                      {!complete && <span className="badge">{TO_COMPLETE}</span>}
                      <span className="hint block">{description}</span>
                    </span>
                  </label>
                  <Instructions id={id} name={name} />
                </li>
              )
            })}
          </ul>
        </>
      )}
      {onCreate && (
        <button type="button" className="button button-light" onClick={onCreate}>
          Créer une compétence
        </button>
      )}
    </>
  )
}

function describeChoice(count: number) {
  if (count === 0) return 'Aucune compétence choisie. Il en faut une pour utiliser l’assistant.'
  return count === 1 ? '1 compétence choisie.' : `${count} compétences choisies.`
}

/** Consignes d'une compétence, lues seulement quand on les ouvre. */
function Instructions({ id, name }: { id: string; name: string }) {
  const [text, setText] = useState<string>()
  async function read() {
    const answer = await ask<{ competence: Competence }>('GET', `/api/competences/${id}`)
    setText(answer.result === 'ok' ? answer.data.competence.text : UNAVAILABLE)
  }
  return (
    <details className="long-text" onToggle={(event) => event.currentTarget.open && void read()}>
      <summary>
        Lire<span className="visually-hidden"> {name}</span>
      </summary>
      <p>{text ?? 'Chargement…'}</p>
    </details>
  )
}
