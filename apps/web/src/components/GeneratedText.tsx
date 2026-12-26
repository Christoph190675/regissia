import { TextArea } from './TextArea.tsx'

/** Texte corrigé à la main, et le texte généré qui lui a servi de base. */
export type Corrected = { text: string; from: string }

type GeneratedTextProps = {
  label: string
  hint: string
  generated: string
  corrected: Corrected | undefined
  error: string | undefined
  /** Reçoit la correction, ou rien quand le texte généré est repris. */
  onChange: (corrected: Corrected | undefined) => void
}

/** Texte généré à partir de réponses, modifiable. Une correction n'est jamais remplacée sans accord. */
export function GeneratedText({ label, hint, generated, corrected, error, onChange }: GeneratedTextProps) {
  return (
    <>
      {corrected && corrected.from !== generated && (
        <p className="notice notice-warning" tabIndex={-1}>
          Les réponses ont changé depuis vos corrections. Votre texte est conservé tel quel.
        </p>
      )}
      <TextArea
        label={label}
        hint={hint}
        rows={12}
        value={corrected?.text ?? generated}
        onChange={(text) => onChange(text === generated ? undefined : { text, from: corrected?.from ?? generated })}
        error={error}
      />
      {corrected && (
        <div>
          <button type="button" className="link-button" onClick={() => onChange(undefined)}>
            Générer le texte à nouveau
          </button>
          <p className="hint">Vos corrections seront perdues.</p>
        </div>
      )}
    </>
  )
}

/** Problème d'un texte corrigé, ou rien. Un texte absent est celui qui a été généré. */
export function checkText(text: string | undefined, max: number): string | undefined {
  if (text === '') return 'Écrivez des instructions, ou générez le texte à nouveau.'
  if (text && text.length > max) return `Le texte compte ${text.length} caractères, pour ${max} au maximum.`
  return undefined
}
