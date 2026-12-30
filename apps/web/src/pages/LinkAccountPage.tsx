import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ask, type ApiResult } from '../api.ts'
import { PageCard } from '../components/PageCard.tsx'
import { announceLink, explainTool, linkAddress, type Tool } from '../tools.ts'

/** Conduit à la page de l'application, où la personne donne son accord. */
export function StartLinkPage() {
  const tool = useParams().tool!
  const [problem, setProblem] = useState<ApiResult>()
  const name = useToolName(tool)
  const started = useRef(false)

  const start = useCallback(async () => {
    setProblem(undefined)
    const answer = await ask<{ url: string }>('POST', `/api/tool-accounts/${encodeURIComponent(tool)}/link`)
    if (answer.result !== 'ok') return setProblem(answer.result)
    // La page de l'application ne doit pas pouvoir agir sur l'onglet de départ.
    window.opener = null
    window.location.assign(answer.data.url)
  }, [tool])

  useEffect(() => {
    if (started.current) return
    started.current = true
    void start()
  }, [start])

  return (
    <PageCard title="Relier mon compte">
      {problem ? (
        <>
          <p role="alert">{explainTool(problem, name)}</p>
          <button type="button" className="button" onClick={() => void start()}>
            Réessayer
          </button>
        </>
      ) : (
        <p role="status">Vous allez arriver sur la page de {name ?? 'l’application'}, pour y donner votre accord…</p>
      )}
    </PageCard>
  )
}

type Outcome = { result: ApiResult; tool: string | undefined }

/** Retour de l'application, après l'accord ou le refus. */
export function FinishLinkPage() {
  const [outcome, setOutcome] = useState<Outcome>()
  const name = useToolName(outcome?.tool)
  const sent = useRef(false)

  useEffect(() => {
    // La réponse de l'application ne sert qu'une fois.
    if (sent.current) return
    sent.current = true
    const returned = new URLSearchParams(window.location.search)
    window.history.replaceState(null, '', window.location.pathname)
    const given = Object.fromEntries(['state', 'code', 'error', 'iss'].flatMap((key) => (returned.get(key) ? [[key, returned.get(key)]] : [])))
    if (!given.state) return setOutcome({ result: 'link_expired', tool: undefined })
    void ask<{ tool: string }>('POST', '/api/tool-accounts/finish', given).then((answer) => {
      setOutcome({ result: answer.result, tool: answer.result === 'ok' ? answer.data.tool : answer.tool })
      if (answer.result === 'ok') announceLink()
    })
  }, [])

  if (!outcome) {
    return (
      <PageCard title="Relier mon compte">
        <p role="status">Un instant…</p>
      </PageCard>
    )
  }
  const { result, tool } = outcome
  if (result === 'ok') {
    return (
      <PageCard title="Votre compte est relié">
        <p role="status">
          Vos assistants peuvent maintenant utiliser {name ?? 'cette application'} avec votre compte. Vous pouvez fermer
          cet onglet et reprendre où vous en étiez.
        </p>
        <Link to="/compte">Voir mes comptes reliés</Link>
      </PageCard>
    )
  }
  return (
    <PageCard title="Votre compte n’est pas relié">
      <p role="alert">{explainTool(result, name)}</p>
      {tool ? <Link to={linkAddress(tool)}>Recommencer</Link> : <Link to="/compte">Voir mes comptes reliés</Link>}
    </PageCard>
  )
}

function useToolName(id: string | undefined) {
  const [tools, setTools] = useState<Tool[]>([])
  useEffect(() => {
    void ask<{ tools: Tool[] }>('GET', '/api/tools').then((answer) => {
      if (answer.result === 'ok') setTools(answer.data.tools)
    })
  }, [])
  return tools.find((tool) => tool.id === id)?.name
}
