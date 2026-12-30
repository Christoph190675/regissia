import { explainIncompatibility, type AssistantTool } from '../tools.ts'
import { AiIcon } from './AiIcon.tsx'
import { LinkAccount } from './LinkAccount.tsx'

type LaunchToolsProps = {
  tools: AssistantTool[]
  company: string
  /** Outils que la personne a décochés pour ce lancement. */
  excluded: string[]
  onChange: (excluded: string[]) => void
}

/** Actif, compatible avec l'IA et relié : il peut servir tout de suite. */
export const isReady = ({ available, compatible, account }: AssistantTool) => available && compatible && account === 'linked'

/** Outils de ce lancement. Un outil qui ne peut pas servir est montré avec la raison, jamais retiré en silence. */
export function LaunchTools({ tools, company, excluded, onChange }: LaunchToolsProps) {
  if (tools.length === 0) return null
  const ready = tools.some((tool) => isReady(tool) && !excluded.includes(tool.tool))
  return (
    <fieldset className="role launch-tools">
      <legend>Outils pour ce lancement</legend>
      {tools.map((tool) => {
        const { tool: id, name: toolName, icon, mode, account } = tool
        const usable = isReady(tool)
        return (
          <div key={id}>
            <label className="claim">
              <input
                type="checkbox"
                checked={usable && !excluded.includes(id)}
                disabled={!usable}
                onChange={() => onChange(excluded.includes(id) ? excluded.filter((one) => one !== id) : [...excluded, id])}
              />
              <AiIcon app={toolName} icon={icon} />
              <span>
                {toolName}
                <span className="hint block">
                  {usable
                    ? mode === 'read'
                      ? 'Consulte seulement'
                      : 'Consulte, et vous demande votre accord avant chaque modification'
                    : `${explainObstacle(tool)} L’assistant travaillera sans ${toolName}.`}
                </span>
              </span>
            </label>
            {tool.available && tool.compatible && account !== 'linked' && (
              <LinkAccount tool={id} name={toolName} again={account === 'to_relink'} />
            )}
          </div>
        )
      })}
      {ready && (
        <p className="hint">
          L’assistant utilise vos comptes. Ce qu’il y lit est envoyé à {company}, et peut figurer dans le
          résultat, visible des membres qui peuvent consulter cet assistant. Avec des outils, un travail échange
          davantage avec l’IA et coûte plus cher.
        </p>
      )}
    </fieldset>
  )
}

function explainObstacle({ available, reason, onlyWith, account }: AssistantTool) {
  if (!available) return 'Il n’est plus actif dans votre organisation.'
  if (reason) return explainIncompatibility(reason, onlyWith)
  return account === 'to_relink' ? 'Votre compte est à relier de nouveau.' : 'Votre compte n’est pas relié.'
}
