import { useId, useState } from 'react'
import { Link } from 'react-router'
import { ask, UNAVAILABLE } from '../api.ts'
import type { ConnectorChoice } from '../assistants.ts'
import { isAdmin } from '../claims.ts'
import { useUser } from '../session.tsx'
import {
  explainIncompatibility,
  explainTool,
  incompatibilityOf,
  listNames,
  MAX_TOOLS,
  modeLabels,
  type AssistantTool,
  type Tool,
  type ToolAccount,
  type ToolAction,
  type ToolMode,
  type ToolSetting,
} from '../tools.ts'
import { AiIcon } from './AiIcon.tsx'
import { LinkAccount } from './LinkAccount.tsx'

type ToolPickerProps = {
  /** Outils actifs de l'organisation, ou rien tant qu'ils sont inconnus. */
  tools: Tool[] | undefined
  failed: boolean
  /** Outils que l'assistant a déjà, même s'ils ne sont plus actifs. */
  current: AssistantTool[]
  /** Connecteur choisi, s'il est connu. */
  connector: ConnectorChoice | undefined
  accounts: ToolAccount[]
  chosen: ToolSetting[]
  onChange: (tools: ToolSetting[]) => void
}

/** Outils à cocher pour un assistant, avec ce qu'il peut y faire. */
export function ToolPicker({ tools, failed, current, connector, accounts, chosen, onChange }: ToolPickerProps) {
  const user = useUser()
  if (!tools) return <p role={failed ? 'alert' : 'status'}>{failed ? UNAVAILABLE : 'Chargement des outils…'}</p>
  const lost = current.filter(({ tool }) => !tools.some(({ id }) => id === tool) && chosen.some((one) => one.tool === tool))
  const full = chosen.length >= MAX_TOOLS
  const remove = (id: string) => onChange(chosen.filter(({ tool }) => tool !== id))
  return (
    <>
      <p tabIndex={-1}>
        Facultatif. Cochez les applications que cet assistant peut utiliser, avec le compte de la personne qui le lance.
      </p>
      {tools.length === 0 && (
        <p>
          Votre organisation n’a pas encore activé d’outil.{' '}
          {isAdmin(user) ? (
            <>
              Vous pouvez en activer sur la page <Link to="/outils">Outils</Link>.
            </>
          ) : (
            'Un administrateur peut en activer.'
          )}
        </p>
      )}
      {full && (
        <p role="status" className="hint">
          Vous avez atteint le maximum de {MAX_TOOLS} outils : décochez-en un pour en choisir un autre.
        </p>
      )}
      <ul className="competence-choices" aria-label="Outils">
        {tools.map((tool) => {
          const { id, name, icon, summary, onlyWith } = tool
          const setting = chosen.find((one) => one.tool === id)
          const reason = incompatibilityOf(tool, connector)
          return (
            <li key={id} className={reason ? 'unusable' : undefined}>
              <label className="claim">
                <input
                  type="checkbox"
                  checked={setting !== undefined}
                  // Un outil devenu incompatible reste coché, et peut être retiré.
                  disabled={!setting && (full || reason !== null)}
                  onChange={() => (setting ? remove(id) : onChange([...chosen, { tool: id, mode: 'read' }]))}
                />
                <AiIcon app={name} icon={icon} />
                <span>
                  <strong>{name}</strong>
                  <span className="hint block">{summary}</span>
                  {reason && <span className="block">{explainIncompatibility(reason, onlyWith)}</span>}
                </span>
              </label>
              {setting && (
                <ModeChoice
                  name={name}
                  value={setting.mode}
                  onChange={(mode) => onChange(chosen.map((one) => (one.tool === id ? { tool: id, mode } : one)))}
                />
              )}
              {setting && user.claims.includes('ASSISTANT:EXPORT') && (
                <Actions tool={id} name={name} linked={accounts.some((one) => one.tool === id && one.status === 'linked')} />
              )}
            </li>
          )
        })}
        {lost.map(({ tool, name, icon }) => (
          <li key={tool} className="unusable">
            <label className="claim">
              <input type="checkbox" checked onChange={() => remove(tool)} />
              <AiIcon app={name} icon={icon} />
              <span>
                <strong>{name}</strong>
                <span className="block">Indisponible : il n’est plus actif dans votre organisation.</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </>
  )
}

function ModeChoice({ name, value, onChange }: { name: string; value: ToolMode; onChange: (mode: ToolMode) => void }) {
  const id = useId()
  return (
    <fieldset className="radios">
      <legend>
        Ce qu’il peut y faire{' '}<span className="visually-hidden">avec {name}</span>
      </legend>
      {(Object.keys(modeLabels) as ToolMode[]).map((mode) => (
        <label key={mode}>
          <input type="radio" name={id} checked={value === mode} onChange={() => onChange(mode)} />
          {modeLabels[mode]}
        </label>
      ))}
    </fieldset>
  )
}

/** Actions de l'outil, demandées à l'application seulement quand on les ouvre. */
function Actions({ tool, name, linked }: { tool: string; name: string; linked: boolean }) {
  const [actions, setActions] = useState<ToolAction[]>()
  const [problem, setProblem] = useState<string>()
  if (!linked) {
    return (
      <p className="hint">
        Pour lire la liste de ses actions : <LinkAccount tool={tool} name={name} />
      </p>
    )
  }

  async function read() {
    setProblem(undefined)
    const answer = await ask<{ actions: ToolAction[] }>('GET', `/api/tool-accounts/${tool}/actions`)
    if (answer.result === 'ok') setActions(answer.data.actions)
    else setProblem(explainTool(answer.result, name))
  }
  return (
    <details className="long-text" onToggle={(event) => event.currentTarget.open && void read()}>
      <summary>
        Lire ses actions{' '}<span className="visually-hidden">dans {name}</span>
      </summary>
      {!actions && !problem && <p role="status">Chargement…</p>}
      {problem && (
        <div role="alert">
          <p>{problem}</p>
          <button type="button" className="link-button" onClick={() => void read()}>
            Réessayer
          </button>
        </div>
      )}
      {!problem && (
        <ul className="tool-actions">
          {actions?.map((action) => (
            <li key={action.name}>
              {action.title} <span className={action.changes ? 'badge' : 'hint'}>{action.changes ? 'Modifie' : 'Consulte'}</span>
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}

type ToolWarningProps = Pick<ToolPickerProps, 'connector' | 'chosen' | 'onChange'> & { tools: Tool[] }

/** Outils choisis que l'IA du connecteur ne peut pas utiliser, avec ceux qui peuvent les remplacer. */
export function ToolWarning({ tools, connector, chosen, onChange }: ToolWarningProps) {
  const concerned = tools.flatMap((tool) => {
    const reason = chosen.some((one) => one.tool === tool.id) && incompatibilityOf(tool, connector)
    return reason ? [{ tool, reason }] : []
  })
  const isUsed = (id: string) => chosen.some(({ tool }) => tool === id)
  return (
    <div role="status">
      {concerned.length > 0 && (
        <div className="notice notice-warning">
          <p>
            Avec ce connecteur, l’assistant ne pourra pas utiliser {listNames(concerned.map(({ tool }) => tool.name))}. Si
            vous continuez, {concerned.length === 1 ? 'cet outil reste choisi' : 'ces outils restent choisis'}, et{' '}
            {concerned.length === 1 ? 'servira' : 'serviront'} de nouveau avec une IA compatible.
          </p>
          <ul>
            {concerned.map(({ tool, reason }) => (
              <li key={tool.id}>
                {tool.name} : {explainIncompatibility(reason, tool.onlyWith)}{' '}
                {tools
                  .filter((other) => tool.similar.includes(other.id) && !isUsed(other.id) && !incompatibilityOf(other, connector))
                  .map((other) => (
                    <button
                      key={other.id}
                      type="button"
                      className="link-button"
                      onClick={() => onChange(chosen.map((one) => (one.tool === tool.id ? { ...one, tool: other.id } : one)))}
                    >
                      Le remplacer par {other.name}
                    </button>
                  ))}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
