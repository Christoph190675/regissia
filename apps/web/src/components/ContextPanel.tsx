import { UNAVAILABLE } from '../api.ts'
import { CONTRADICTION, mayContradict, questions, type SpaceContext } from '../context.ts'

type ContextPanelProps = {
  context: SpaceContext | undefined
  failed: boolean
  /** Absent sans le droit de modifier. */
  onEdit: (() => void) | undefined
}

/** Contexte que reçoivent les assistants de l'espace affiché, et d'où il vient. */
export function ContextPanel({ context, failed, onEdit }: ContextPanelProps) {
  return (
    <section className="context" aria-labelledby="contexte">
      <div className="context-top">
        <h3 id="contexte">Contexte</h3>
        {context && onEdit && (
          <button type="button" className="link-button" onClick={onEdit}>
            {context.complete ? 'Modifier le contexte' : 'Compléter le contexte'}
          </button>
        )}
      </div>
      {!context && <p role="status">{failed ? UNAVAILABLE : 'Chargement…'}</p>}
      {context && <Details context={context} />}
    </section>
  )
}

function Details({ context }: { context: SpaceContext }) {
  const { answers, inherited, instructions, outdated, complete } = context
  // Un même parent peut donner plusieurs réponses.
  const parents = new Map(questions.flatMap(({ name }) => inherited[name].map((parent) => [parent.id, parent.name])))
  const names = [...parents.values()].map((name) => `« ${name} »`)
  return (
    <>
      {!complete && (
        <p>
          {instructions
            ? 'Le contexte est incomplet : au moins une question n’a pas encore de réponse.'
            : 'Cet espace n’a pas encore de contexte. Trois questions suffisent pour expliquer qui vous êtes et ce que vous attendez.'}
        </p>
      )}
      {outdated && (
        <p className="notice notice-warning">
          Les réponses ont changé depuis que ce texte a été corrigé à la main. Il est conservé tel quel, et peut être
          généré à nouveau en modifiant le contexte.
        </p>
      )}
      {mayContradict(inherited, answers) && <p className="notice notice-warning">{CONTRADICTION}</p>}
      {instructions && (
        <details>
          <summary>Lire les instructions</summary>
          <p className="instructions">{instructions}</p>
        </details>
      )}
      {names.length > 0 && <p className="hint">Réponses héritées de {names.join(', ')}.</p>}
    </>
  )
}
