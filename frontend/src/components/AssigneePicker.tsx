import { useState, type KeyboardEvent } from 'react'
import type { User } from '../api.ts'
import { plain } from '../format.ts'
import Icon from './Icon.tsx'
import UserAvatar from './UserAvatar.tsx'

type Props = { members: User[]; value: number | null; onPick: (id: number | null) => void }

/** Busca do responsavel enquanto digita, pelo nome ou pelo e-mail. */
export default function AssigneePicker({ members, value, onPick }: Props) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  const term = plain(query)
  const found = members.filter((m) => plain(m.name).includes(term) || plain(m.email).includes(term))
  const options: (User | null)[] = term ? found : [null, ...found]
  const index = Math.min(active, options.length - 1)

  function keys(event: KeyboardEvent) {
    if (!options.length) return
    if (event.key === 'ArrowDown') setActive((index + 1) % options.length)
    else if (event.key === 'ArrowUp') setActive((index + options.length - 1) % options.length)
    else if (event.key === 'Enter') onPick(options[index]?.id ?? null)
    else return
    event.preventDefault()
  }

  return (
    <div className="assignee">
      <input className="input" role="combobox" aria-label="Buscar responsável" aria-expanded="true" autoComplete="off" autoFocus
        placeholder="Nome ou e-mail" value={query} onKeyDown={keys} onChange={(e) => { setQuery(e.target.value); setActive(0) }} />
      <div role="listbox" aria-label="Pessoas">
        {options.map((m, i) => (
          <button key={m?.id ?? 0} type="button" role="option" aria-selected={i === index} tabIndex={-1}
            className={`chip-option person ${(m?.id ?? null) === value ? 'current' : ''}`}
            onMouseEnter={() => setActive(i)} onClick={() => onPick(m?.id ?? null)}>
            {m ? <UserAvatar name={m.name} /> : <Icon name="person_off" size={20} />}
            <span><strong>{m?.name ?? 'Ninguém'}</strong>{m && <small>{m.email}</small>}</span>
          </button>
        ))}
        {options.length === 0 && <p className="muted">Ninguém encontrado</p>}
      </div>
    </div>
  )
}
