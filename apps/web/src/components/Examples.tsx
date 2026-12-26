type ExamplesProps = { label: string; values: string[]; onPick: (value: string) => void }

/** Idées à reprendre d'un clic. */
export function Examples({ label, values, onPick }: ExamplesProps) {
  return (
    <div className="examples" role="group" aria-label={label}>
      {values.map((value) => (
        <button key={value} type="button" onClick={() => onPick(value)}>
          {value}
        </button>
      ))}
    </div>
  )
}
