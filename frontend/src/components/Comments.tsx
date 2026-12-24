import { useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import type { Comment, Entry, User } from '../api.ts'
import { moment, plain } from '../format.ts'
import Icon from './Icon.tsx'
import UserAvatar from './UserAvatar.tsx'

type Props = { comments: Comment[]; history: Entry[]; members: User[]; onSend: (body: string) => Promise<boolean>; canSend: boolean }

// Destaca os nomes citados. Os longos vem primeiro, para "@Ana Maria" nao parar em "@Ana"
function highlight(body: string, members: User[]): ReactNode[] {
  const names = members.map((m) => m.name).sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (!names.length) return [body]
  return body.split(new RegExp(`(@(?:${names.join('|')}))`, 'i'))
    .map((part, i) => (i % 2 ? <span key={i} className="mention">{part}</span> : part))
}

/** Conversa e historico juntos, do mais novo para o mais antigo. */
export default function Comments({ comments, history, members, onSend, canSend }: Props) {
  const [showHistory, setShowHistory] = useState(true)
  const [body, setBody] = useState('')
  const [caret, setCaret] = useState(0)
  const [active, setActive] = useState(0)
  const [closed, setClosed] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)

  // O que foi digitado depois do ultimo @ antes do cursor
  const typed = /(?:^|\s)@([^@\n]{0,30})$/.exec(body.slice(0, caret))?.[1]
  const found = typed === undefined || closed ? []
    : members.filter((m) => plain(m.name).includes(plain(typed)) || plain(m.email).startsWith(plain(typed))).slice(0, 6)
  const index = Math.min(active, found.length - 1)

  function pick(person: User) {
    const start = caret - typed!.length - 1
    const text = `${body.slice(0, start)}@${person.name} `
    setBody(text + body.slice(caret))
    setCaret(text.length)
    setClosed(true)
    requestAnimationFrame(() => {
      field.current?.focus()
      field.current?.setSelectionRange(text.length, text.length)
    })
  }

  async function send(event?: FormEvent) {
    event?.preventDefault()
    if (body.trim() && (await onSend(body))) {
      setBody('')
      setCaret(0)
    }
  }

  function keys(event: KeyboardEvent) {
    if (found.length) {
      if (event.key === 'ArrowDown') setActive((index + 1) % found.length)
      else if (event.key === 'ArrowUp') setActive((index + found.length - 1) % found.length)
      else if (event.key === 'Enter' || event.key === 'Tab') pick(found[index])
      else if (event.key === 'Escape') setClosed(true)
      else return
      event.preventDefault()
      event.stopPropagation()
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      void send()
    }
  }

  // O registro "comentou" repetiria o proprio comentario
  const items = [
    ...comments.map((c) => ({ key: `c${c.id}`, at: c.at, who: c.who, body: c.body as string | null, what: '' })),
    ...(showHistory ? history.filter((h) => h.what !== 'comentou') : [])
      .map((h, i) => ({ key: `h${i}-${h.at}`, at: h.at, who: h.who, body: null, what: h.what })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  // Mudancas seguidas da mesma pessoa, em poucos minutos, viram um grupo que abre ao clicar
  const feed: (typeof items)[] = []
  for (const item of items) {
    const group = feed.at(-1)
    const last = group?.at(-1)
    if (last && item.body === null && last.body === null && item.who === last.who && Date.parse(last.at) - Date.parse(item.at) < 10 * 60000) group!.push(item)
    else feed.push([item])
  }

  return (
    <>
      <div className="activity-head">
        <h3><Icon name="forum" size={18} />Atividade</h3>
        <button type="button" className="add" aria-pressed={showHistory} onClick={() => setShowHistory((v) => !v)}>
          {showHistory ? 'Ocultar histórico' : 'Mostrar histórico'}
        </button>
      </div>
      {canSend && (
        <form onSubmit={send}>
          <div className="mention-field">
            <textarea ref={field} className="input" aria-label="Novo comentário" rows={3} maxLength={5000}
              placeholder="Escreva um comentário. Use @ para citar alguém" value={body} onKeyDown={keys}
              onChange={(e) => { setBody(e.target.value); setCaret(e.target.selectionStart); setActive(0); setClosed(false) }}
              onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
              onBlur={() => setClosed(true)} />
            {found.length > 0 && (
              <ul className="mention-options" role="listbox" aria-label="Pessoas para citar">
                {found.map((m, i) => (
                  <li key={m.id} role="option" aria-selected={i === index} onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => { e.preventDefault(); pick(m) }}>
                    <UserAvatar name={m.name} />
                    <span><strong>{m.name}</strong><small>{m.email}</small></span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="send">
            <small className="muted">Ctrl+Enter envia</small>
            <button className="btn btn-primary btn-sm">Comentar</button>
          </div>
        </form>
      )}
      {feed.length === 0 && <p className="muted">Nada por aqui ainda.</p>}
      <ul className="feed">
        {feed.map(([item, ...more]) => (
          <li key={item.key}>
            <UserAvatar name={item.who} />
            {item.body === null ? (
              <span>
                <strong>{item.who}</strong> {item.what}<small>{moment(item.at)}</small>
                {more.length > 0 && (
                  <details className="more-changes">
                    <summary>{more.length === 1 ? 'mais 1 mudança' : `mais ${more.length} mudanças`}</summary>
                    <ul>{more.map((m) => <li key={m.key}>{m.what}<small>{moment(m.at)}</small></li>)}</ul>
                  </details>
                )}
              </span>
            ) : (
              <span><strong>{item.who}</strong><small>{moment(item.at)}</small><span className="bubble">{highlight(item.body, members)}</span></span>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}
