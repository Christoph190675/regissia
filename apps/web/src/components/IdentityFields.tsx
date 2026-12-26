import { useId } from 'react'
import { colors, descriptionIdeas, icons, SpaceIcon, toneOf, type Appearance } from '../appearance.tsx'
import { Examples } from './Examples.tsx'
import { Field } from './Field.tsx'

export type Identity = { name: string } & Appearance
export type IdentityErrors = { name?: string; description?: string }

export const NAME_TAKEN = 'Un espace porte déjà ce nom à cet endroit.'
const MAX_DESCRIPTION = 200

/** Erreurs à afficher, ou rien si la saisie convient. */
export function checkIdentity({ name, description }: Identity): IdentityErrors | undefined {
  const errors: IdentityErrors = {
    ...(!name.trim() && { name: 'Indiquez un nom.' }),
    ...(description.trim().length > MAX_DESCRIPTION && {
      description: `La description compte ${description.trim().length} caractères, pour ${MAX_DESCRIPTION} au maximum.`,
    }),
  }
  return Object.keys(errors).length > 0 ? errors : undefined
}

type IdentityFieldsProps = {
  value: Identity
  errors: IdentityErrors | undefined
  onChange: (value: Identity) => void
}

/** Nom et apparence d'un espace. */
export function IdentityFields({ value, errors, onChange }: IdentityFieldsProps) {
  const group = useId()
  return (
    <>
      <Field
        label="Nom de l’espace"
        autoComplete="off"
        maxLength={100}
        value={value.name}
        onChange={(event) => onChange({ ...value, name: event.target.value })}
        error={errors?.name}
      />
      <div className="field">
        <Field
          label="Description (facultatif)"
          autoComplete="off"
          value={value.description}
          onChange={(event) => onChange({ ...value, description: event.target.value })}
          hint={`${MAX_DESCRIPTION} caractères au maximum.`}
          error={errors?.description}
        />
        <Examples
          label="Idées de description"
          values={descriptionIdeas}
          onPick={(description) => onChange({ ...value, description })}
        />
      </div>
      <fieldset className="choices">
        <legend>Icône</legend>
        {Object.entries(icons).map(([icon, { label }]) => (
          <label key={icon} title={label}>
            <input
              type="radio"
              name={`${group}-icone`}
              checked={value.icon === icon}
              onChange={() => onChange({ ...value, icon })}
            />
            <SpaceIcon icon={icon} />
            <span className="visually-hidden">{label}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="choices">
        <legend>Couleur</legend>
        {Object.entries(colors).map(([color, { label }]) => (
          <label key={color} title={label}>
            <input
              type="radio"
              name={`${group}-couleur`}
              checked={value.color === color}
              onChange={() => onChange({ ...value, color })}
            />
            <span className="swatch" style={toneOf(color)} />
            <span className="visually-hidden">{label}</span>
          </label>
        ))}
      </fieldset>
    </>
  )
}
