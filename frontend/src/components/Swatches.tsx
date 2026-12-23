import { COLORS } from './IconPicker.tsx'
import Icon from './Icon.tsx'

type Props = { label: string; value: string | null | undefined; onChange: (color: string | null) => void; allowNone?: boolean }

/** Bolinhas de cor das etiquetas e da capa. */
export default function Swatches({ label, value, onChange, allowNone }: Props) {
  return (
    <div className="swatches" role="group" aria-label={label}>
      {allowNone && (
        <button type="button" className="swatch none" aria-label="Sem cor" title="Sem cor" aria-pressed={!value} onClick={() => onChange(null)}>
          <Icon name="block" size={16} />
        </button>
      )}
      {COLORS.map(([color, name]) => (
        <button key={color} type="button" className="swatch" style={{ background: color }} aria-label={name} title={name}
          aria-pressed={value === color} onClick={() => onChange(color)}>
          {value === color && <Icon name="check" size={16} />}
        </button>
      ))}
    </div>
  )
}
