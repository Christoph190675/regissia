import type { ReactNode } from 'react'
import claude from '../../../api/src/providers/anthropic/icon.svg?raw'
import gemini from '../../../api/src/providers/gemini/icon.svg?raw'
import chatgpt from '../../../api/src/providers/openai/icon.svg?raw'
import { AiIcon } from './AiIcon.tsx'

/** Comment ajouter le fichier téléchargé à chaque IA. */
export function ImportGuides() {
  return (
    <>
      <Guide app="Claude" icon={claude} url="https://support.claude.com/en/articles/12512180-use-skills-in-claude">
        <p>Ouvert à toutes les offres, gratuite comprise.</p>
        <ol>
          <li>Dans les réglages, vérifiez que la création de fichiers est activée.</li>
          <li>
            Ouvrez « Plugins » dans le menu de gauche, puis « Add » et « Upload plugin ». Si votre menu affiche «
            Customize », passez par « Skills », « + », « Create skill » et « Upload a skill ».
          </li>
          <li>Choisissez le fichier téléchargé.</li>
        </ol>
      </Guide>
      <Guide app="ChatGPT" icon={chatgpt} url="https://help.openai.com/en/articles/20001066-skills-in-chatgpt">
        <p>
          L’aide d’OpenAI ne cite que les offres Business, Enterprise, Healthcare et Edu. Elle indique où importer le
          fichier selon votre offre.
        </p>
      </Guide>
      <Guide app="Gemini" icon={gemini} url="https://support.google.com/gemini/answer/18977944">
        <ol>
          <li>Ouvrez la page des skills, puis « Create » et « Upload ».</li>
          <li>Choisissez le fichier téléchargé, puis « Upload ».</li>
          <li>Relisez le résultat, puis « Create ».</li>
        </ol>
      </Guide>
      <p className="hint">Les noms des menus peuvent changer : l’aide de chaque IA fait foi.</p>
    </>
  )
}

function Guide({ app, icon, url, children }: { app: string; icon: string; url: string; children: ReactNode }) {
  return (
    <details className="guide">
      <summary>
        <AiIcon app={app} icon={icon} />
        Ajouter à {app}
      </summary>
      {children}
      <p>
        <a href={url} target="_blank" rel="noreferrer">
          Aide de {app} (nouvel onglet)
        </a>
      </p>
    </details>
  )
}
