import { useState, type KeyboardEvent } from 'react'
import type { User } from '../api.ts'
import { plain } from '../format.ts'
import Icon from './Icon.tsx'
import UserAvatar from './UserAvatar.tsx'

type Props = { members: User[]; value: number | null; onChange: (id: number | null) => void }

/** Responsavel com busca enquanto digita, pelo nome ou pelo e-mail. */
export default function AssigneePicker({ members, value, onChange }: Props) {
  const current = members.find((m) => m.id === value)
  // Sem texto digitado o campo mostra quem e o responsavel
  const [query, setQuery] = useState<string>()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  const term = plain(query ?? '')
  const found = members.filter((m) => plain(m.name).includes(term) || plain(m.email).includes(term))
  const options: (User | null)[] = term ? found : [null, ...found]
  const index = Math.min(active, options.length - 1)

  function close() {
    setOpen(false)
    setQuery(undefined)
    setActive(0)
  }

  function pick(person: User | null) {
    close()
    if ((person?.id ?? null) !== value) onChange(person?.id ?? null)
  }

  function keys(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      if (open) setActive((index + 1) % options.length)
      setOpen(true)
    } else if (event.key === 'ArrowUp' && open) setActive((index + options.length - 1) % options.length)
    else if (event.key === 'Enter' && open && options.length) pick(options[index])
    else if (event.key === 'Escape' && open) {
      close()
      event.stopPropagation()
    } else return
    event.preventDefault()
  }

  return (
    <div className="assignee">
      {current && query === undefined ? <UserAvatar name={current.name} /> : <Icon name="person" size={18} />}
      <input className="input" role="combobox" aria-label="Responsável" aria-expanded={open} autoComplete="off"
        placeholder="Ninguém. Digite para buscar"
        value={query ?? current?.name ?? (value === null ? '' : 'Fora da área')}
        onFocus={(e) => { setOpen(true); e.target.select() }} onClick={() => setOpen(true)} onBlur={close} onKeyDown={keys}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0) }} />
      {open && (
        <ul className="mention-options" role="listbox" aria-label="Pessoas">
          {options.map((m, i) => (
            <li key={m?.id ?? 0} role="option" aria-selected={i === index} onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => { e.preventDefault(); pick(m) }}>
              {m ? <UserAvatar name={m.name} /> : <Icon name="person_off" size={20} />}
              <span><strong>{m?.name ?? 'Ninguém'}</strong>{m && <small>{m.email}</small>}</span>
            </li>
          ))}
          {options.length === 0 && <li className="muted">Ninguém encontrado</li>}
        </ul>
      )}
    </div>
  )
}
