import { useState } from 'react'
import type { User } from '../api.ts'
import { plain } from '../format.ts'
import Icon from './Icon.tsx'
import UserAvatar from './UserAvatar.tsx'

type Props = { members: User[]; value: string | null; onPick: (name: string | null) => void }

/** Quem pediu: alguem da area ou qualquer nome digitado. */
export default function RequesterPicker({ members, value, onPick }: Props) {
  const [query, setQuery] = useState('')
  const typed = query.trim()
  const found = members.filter((m) => plain(m.name).includes(plain(typed)))

  return (
    <div className="assignee">
      <input className="input" aria-label="Nome do solicitante" maxLength={80} autoComplete="off" autoFocus placeholder="Digite o nome e Enter"
        value={query} onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && typed) { e.preventDefault(); onPick(found.length === 1 ? found[0].name : typed) } }} />
      {typed && !found.some((m) => plain(m.name) === plain(typed)) && (
        <button type="button" className="chip-option" onClick={() => onPick(typed)}><Icon name="add" size={16} /><span>Usar "{typed}"</span></button>
      )}
      {found.map((m) => (
        <button key={m.id} type="button" className="chip-option person" onClick={() => onPick(m.name)}>
          <UserAvatar name={m.name} /><span><strong>{m.name}</strong></span>
        </button>
      ))}
      {value && (
        <button type="button" className="chip-option" onClick={() => onPick(null)}><Icon name="person_off" size={16} /><span>Tirar solicitante</span></button>
      )}
    </div>
  )
}
