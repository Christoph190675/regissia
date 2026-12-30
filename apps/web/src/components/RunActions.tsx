import type { ActionStatus, RunAction } from '../tools.ts'
import { ActionContent } from './ActionContent.tsx'
import { AiIcon } from './AiIcon.tsx'

type RunActionsProps = { actions: RunAction[] }

/** Ce que l'assistant a consulté, modifié ou proposé dans les applications pendant un travail. */
export function RunActions({ actions }: RunActionsProps) {
  if (actions.length === 0) return null
  return (
    <>
      <h3>Dans vos applications</h3>
      <ul className="run-actions" aria-label="Actions dans vos applications">
        {actions.map((action) => (
          <li key={action.id}>
            <div className="with-icon">
              <AiIcon app={action.toolName} icon={action.icon} />
              <span>
                {action.toolName} : {action.actionTitle}{' '}
                <span className={`run-status run-${tones[action.status]}`}>{describe(action)}</span>
                <span className="hint block">
                  {new Date(action.createdAt).toLocaleTimeString('fr-FR', { timeStyle: 'short' })}
                  {action.status === 'uncertain' && `. ${action.toolName} n’a pas répondu clairement : vérifiez là-bas si c’est fait.`}
                </span>
              </span>
            </div>
            {action.content && (
              <details className="long-text">
                <summary>
                  Voir ce qui était proposé{' '}<span className="visually-hidden">dans {action.toolName}</span>
                </summary>
                <ActionContent content={action.content} />
              </details>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

const tones: Record<ActionStatus, string> = {
  waiting: 'running',
  running: 'running',
  done: 'done',
  failed: 'failed',
  uncertain: 'failed',
  refused: 'idle',
  expired: 'idle',
  cancelled: 'idle',
}

function describe({ status, changes }: RunAction) {
  switch (status) {
    case 'waiting':
      return 'Accord demandé'
    case 'running':
      return 'En cours'
    case 'done':
      return changes ? 'Accepté et fait' : 'Consulté'
    case 'failed':
      return 'Échec'
    case 'uncertain':
      return 'À vérifier'
    case 'refused':
      return 'Refusé'
    case 'expired':
      return 'Sans réponse, pas fait'
    case 'cancelled':
      return 'Annulé'
  }
}
