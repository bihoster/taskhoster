import { useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import type { Person } from '../api.ts'
import { plain } from '../format.ts'
import Icon from './Icon.tsx'
import UserAvatar from './UserAvatar.tsx'

// Participantes por pagina, para a janela nao crescer sem fim
const PAGE_SIZE = 5

type Props = {
  people: Person[]; chosen: number[]; onAdd: (ids: number[]) => void; onRemove: (id: number) => void
  /** Lista de participantes de uma area que ja existe, em linhas, no lugar das etiquetas */
  rows?: { me: number | undefined }
  /** Texto do campo, quando a lista tem mais que pessoas. Numero negativo e um grupo */
  placeholder?: string
}

/** Convite como no Trello e no Notion: digita o nome ou e-mail, escolhe na sugestao e a pessoa vira uma etiqueta. */
export default function PeoplePicker({ people, chosen, onAdd, onRemove, rows, placeholder = 'Digite um nome ou e-mail' }: Props) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [notice, setNotice] = useState('')
  const [page, setPage] = useState(0)
  const inside = chosen.map((id) => people.find((p) => p.id === id)).filter((p) => p !== undefined)
  const found = people.filter((p) => !chosen.includes(p.id) && plain(`${p.name} ${p.email}`).includes(plain(text.trim()))).slice(0, 6)
  const index = Math.min(active, found.length - 1)
  const pages = Math.max(1, Math.ceil(inside.length / PAGE_SIZE))
  // Retirar a unica pessoa da ultima pagina volta para a anterior
  const current = Math.min(page, pages - 1)
  const first = current * PAGE_SIZE

  function add(ids: number[]) {
    onAdd(ids)
    setText('')
    setActive(0)
    setOpen(false)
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
    } else if (event.key === 'Backspace' && !rows && !text && inside.length) {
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
      {!rows && inside.length > 0 && (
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
      <div className="people-field">
      <input className="input" role="combobox" aria-label="Convidar pessoas" aria-expanded={open} aria-autocomplete="list"
        placeholder={placeholder} value={text} autoComplete="off" onKeyDown={keyDown} onPaste={paste}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onBlur={() => setOpen(false)}
        onChange={(e) => { setText(e.target.value); setActive(0); setOpen(true); setNotice('') }} />
      {open && (
        // Segura o foco no campo para o clique chegar antes de a lista fechar
        <ul className="people-options" role="listbox" onMouseDown={(e) => e.preventDefault()}>
          {found.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === index} className="people-option" onMouseEnter={() => setActive(i)} onClick={() => add([p.id])}>
              {p.id < 0 ? <Icon name="group" /> : <UserAvatar name={p.name} />}
              <span><strong>{p.name}</strong><span className="muted">{p.email}</span></span>
            </li>
          ))}
          {found.length === 0 && <li className="people-option muted">Ninguém encontrado</li>}
        </ul>
      )}
      </div>
      {notice && <p className="muted" role="status">{notice}</p>}
      {rows && (
        <>
          <p className="people-count">{inside.length === 1 ? '1 participante' : `${inside.length} participantes`}</p>
          <ul className="people-rows">
            {inside.slice(first, first + PAGE_SIZE).map((p) => (
              <li key={p.id} className="people-row">
                <UserAvatar name={p.name} />
                <span className="people-row-text">
                  <strong>{p.name}{p.id === rows.me && <span className="people-you">Você</span>}</strong>
                  <span className="muted">{p.email}</span>
                </span>
                <button type="button" className="btn btn-ghost btn-sm" aria-label={p.id === rows.me ? 'Sair da área' : `Remover ${p.name}`}
                  onClick={() => onRemove(p.id)}>{p.id === rows.me ? 'Sair' : 'Remover'}</button>
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <nav className="people-pages" aria-label="Páginas de participantes">
              <span className="muted">{first + 1} a {Math.min(first + PAGE_SIZE, inside.length)} de {inside.length}</span>
              <button type="button" className="btn btn-secondary btn-sm" disabled={current === 0} onClick={() => setPage(current - 1)}>Anterior</button>
              <button type="button" className="btn btn-secondary btn-sm" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>Próxima</button>
            </nav>
          )}
        </>
      )}
    </div>
  )
}
