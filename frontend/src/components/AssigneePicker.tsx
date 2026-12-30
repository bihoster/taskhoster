import { useState, type KeyboardEvent } from 'react'
import type { User } from '../api.ts'
import { plain } from '../format.ts'
import Icon from './Icon.tsx'
import UserAvatar from './UserAvatar.tsx'

type Props = { members: User[]; value: number[]; onChange: (ids: number[]) => void }

/** Marca e desmarca responsaveis, buscando pelo nome ou pelo e-mail. */
export default function AssigneePicker({ members, value, onChange }: Props) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  const term = plain(query)
  const found = members.filter((m) => plain(m.name).includes(term) || plain(m.email).includes(term))
  const options: (User | null)[] = term ? found : [null, ...found]
  const index = Math.min(active, options.length - 1)

  // Ninguem limpa a lista; clicar numa pessoa a inclui ou tira
  const pick = (m: User | null) => onChange(!m ? [] : value.includes(m.id) ? value.filter((id) => id !== m.id) : [...value, m.id])
  const current = (m: User | null) => (m ? value.includes(m.id) : value.length === 0)

  function keys(event: KeyboardEvent) {
    if (!options.length) return
    if (event.key === 'ArrowDown') setActive((index + 1) % options.length)
    else if (event.key === 'ArrowUp') setActive((index + options.length - 1) % options.length)
    else if (event.key === 'Enter') pick(options[index])
    else return
    event.preventDefault()
  }

  return (
    <div className="assignee">
      <input className="input" role="combobox" aria-label="Buscar responsável" aria-expanded="true" autoComplete="off" autoFocus
        placeholder="Nome ou e-mail" value={query} onKeyDown={keys} onChange={(e) => { setQuery(e.target.value); setActive(0) }} />
      <div role="listbox" aria-label="Pessoas" aria-multiselectable="true">
        {options.map((m, i) => (
          <button key={m?.id ?? 0} type="button" role="option" aria-selected={i === index} tabIndex={-1}
            className={`chip-option person ${current(m) ? 'current' : ''}`}
            onMouseEnter={() => setActive(i)} onClick={() => pick(m)}>
            {m ? <UserAvatar name={m.name} /> : <Icon name="person_off" size={20} />}
            <span><strong>{m?.name ?? 'Ninguém'}</strong>{m && <small>{m.email}</small>}</span>
            {m && value.includes(m.id) && <Icon name="check" size={18} />}
          </button>
        ))}
        {options.length === 0 && <p className="muted">Ninguém encontrado</p>}
      </div>
    </div>
  )
}
