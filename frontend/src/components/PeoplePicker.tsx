import { useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import type { Person } from '../api.ts'
import UserAvatar from './UserAvatar.tsx'

type Props = { people: Person[]; chosen: number[]; onAdd: (ids: number[]) => void; onRemove: (id: number) => void }

const plain = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** Convite como no Trello e no Notion: digita o nome ou e-mail, escolhe na sugestao e a pessoa vira uma etiqueta. */
export default function PeoplePicker({ people, chosen, onAdd, onRemove }: Props) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [notice, setNotice] = useState('')
  const inside = chosen.map((id) => people.find((p) => p.id === id)).filter((p) => p !== undefined)
  const found = people.filter((p) => !chosen.includes(p.id) && plain(`${p.name} ${p.email}`).includes(plain(text.trim()))).slice(0, 6)
  const index = Math.min(active, found.length - 1)

  function add(ids: number[]) {
    onAdd(ids)
    setText('')
    setActive(0)
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      if (found.length) setActive((index + (event.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length)
    } else if (event.key === 'Enter') {
      // Enter escolhe a pessoa em vez de enviar o formulario
      event.preventDefault()
      if (open && found[index]) add([found[index].id])
    } else if (event.key === 'Backspace' && !text && inside.length) {
      onRemove(inside[inside.length - 1].id)
    } else if (event.key === 'Escape' && open) {
      // Fecha so a sugestao, nao a janela
      event.nativeEvent.stopImmediatePropagation()
      setOpen(false)
    }
  }

  // Colar varios e-mails de uma vez inclui todos os que ja tem usuario
  function paste(event: ClipboardEvent<HTMLInputElement>) {
    const emails = event.clipboardData.getData('text').toLowerCase().split(/[\s,;]+/).filter((part) => part.includes('@'))
    if (emails.length < 2) return
    event.preventDefault()
    const matched = people.filter((p) => emails.includes(p.email.toLowerCase()))
    add(matched.map((p) => p.id).filter((id) => !chosen.includes(id)))
    const missing = emails.filter((email) => !matched.some((p) => p.email.toLowerCase() === email))
    setNotice(missing.length ? `Sem usuário com: ${missing.join(', ')}` : '')
  }

  return (
    <div className="people-picker">
      {inside.length > 0 && (
        <ul className="people-chips">
          {inside.map((p) => (
            <li key={p.id} className="people-chip" title={p.email}>
              <UserAvatar name={p.name} />
              {p.name}
              <button type="button" aria-label={`Remover ${p.name}`} onClick={() => onRemove(p.id)}>&times;</button>
            </li>
          ))}
        </ul>
      )}
      <input className="input" role="combobox" aria-label="Convidar pessoas" aria-expanded={open} aria-autocomplete="list"
        placeholder="Digite um nome ou e-mail" value={text} autoComplete="off" onKeyDown={keyDown} onPaste={paste}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onBlur={() => setOpen(false)}
        onChange={(e) => { setText(e.target.value); setActive(0); setOpen(true); setNotice('') }} />
      {open && (
        // Segura o foco no campo para o clique chegar antes de a lista fechar
        <ul className="people-options" role="listbox" onMouseDown={(e) => e.preventDefault()}>
          {found.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === index} className="people-option" onMouseEnter={() => setActive(i)} onClick={() => add([p.id])}>
              <UserAvatar name={p.name} />
              <span><strong>{p.name}</strong><span className="muted">{p.email}</span></span>
            </li>
          ))}
          {found.length === 0 && <li className="people-option muted">Ninguém encontrado</li>}
        </ul>
      )}
      {notice && <p className="muted" role="status">{notice}</p>}
    </div>
  )
}
