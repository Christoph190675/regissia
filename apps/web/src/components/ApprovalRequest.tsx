import { useState } from 'react'
import { send } from '../api.ts'
import type { RunAction } from '../tools.ts'
import { ActionContent } from './ActionContent.tsx'
import { AiIcon } from './AiIcon.tsx'
import { explainAssistant } from './AssistantWizard.tsx'

type ApprovalRequestProps = { runId: string; action: RunAction; onAnswered: () => Promise<void> }

/** Modification proposée par l'assistant. Rien n'est fait tant que la personne n'a pas accepté. */
export function ApprovalRequest({ runId, action, onAnswered }: ApprovalRequestProps) {
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string>()
  const { id, toolName, icon, actionTitle, content, deadline } = action

  async function answer(accept: boolean) {
    if (sending) return
    setSending(true)
    setProblem(undefined)
    const result = await send('POST', `/api/runs/${runId}/actions/${id}`, { accept })
    if (result !== 'ok') setProblem(result === 'already_answered' ? 'Cette demande n’attend plus de réponse.' : explainAssistant(result))
    // La demande va disparaître : le clavier reprend au titre des résultats.
    else document.getElementById('resultats')?.focus()
    await onAnswered()
    setSending(false)
  }

  return (
    <section className="approval" aria-labelledby={`accord-${id}`}>
      <h3 id={`accord-${id}`}>Votre accord est demandé</h3>
      <p className="with-icon">
        <AiIcon app={toolName} icon={icon} />
        <span>
          L’assistant propose une modification dans {toolName} : <strong>{actionTitle}</strong>
        </span>
      </p>
      <ActionContent content={content ?? {}} />
      <p className="hint">
        Relisez tout : une modification ne s’annule pas toujours.
        {deadline && ` Sans réponse avant ${new Date(deadline).toLocaleTimeString('fr-FR', { timeStyle: 'short' })}, elle ne sera pas faite.`}
      </p>
      {problem && (
        <p className="notice notice-error" role="alert">
          {problem}
        </p>
      )}
      <div className="panel-links">
        <button type="button" className="button" aria-disabled={sending} onClick={() => void answer(true)}>
          Accepter
        </button>
        <button type="button" className="button button-light" aria-disabled={sending} onClick={() => void answer(false)}>
          Refuser
        </button>
      </div>
    </section>
  )
}
