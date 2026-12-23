import type { ReactNode } from 'react'
import Chip from './Chip.tsx'
import Icon from './Icon.tsx'

export type Option<T> = { value: T; label: string; icon?: ReactNode }

type Props<T> = { label: string; value: T; options: Option<T>[]; onChange: (value: T) => void; tone?: string; empty?: boolean }

export default function ChipMenu<T extends string | number | null>({ label, value, options, onChange, tone, empty }: Props<T>) {
  const current = options.find((o) => o.value === value)
  return (
    <Chip label={label} value={current?.label ?? label} icon={current?.icon} tone={tone} empty={empty}>
      {(close) => (
        <div role="listbox" aria-label={label}>
          {options.map((o) => (
            <button key={String(o.value)} type="button" role="option" aria-selected={o.value === value} className="chip-option"
              autoFocus={o.value === value} onClick={() => { close(); if (o.value !== value) onChange(o.value) }}>
              {o.icon}<span>{o.label}</span>{o.value === value && <Icon name="check" size={16} />}
            </button>
          ))}
        </div>
      )}
    </Chip>
  )
}
