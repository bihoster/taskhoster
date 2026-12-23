import { useState, type FormEvent } from 'react'
import type { Comment, User } from '../api.ts'
import { moment } from '../format.ts'

type Props = { comments: Comment[]; members: User[]; onSend: (body: string) => Promise<boolean>; canSend: boolean }

export default function Comments({ comments, members, onSend, canSend }: Props) {
  const [body, setBody] = useState('')

  async function send(event: FormEvent) {
    event.preventDefault()
    if (body.trim() && (await onSend(body))) setBody('')
  }

  return (
    <>
      <h3>Comentários</h3>
      <ul className="comments">
        {comments.map((c) => (
          <li key={c.id}>
            <strong>{c.who}</strong> <small>{moment(c.at)}</small>
            <p>{c.body}</p>
          </li>
        ))}
      </ul>
      {canSend && (
      <form onSubmit={send}>
        <textarea className="input" aria-label="Novo comentário" rows={3} maxLength={5000} placeholder="Escreva um comentário"
          value={body} onChange={(e) => setBody(e.target.value)} />
        <div className="send">
          <select className="input mention" aria-label="Mencionar" value=""
            onChange={(e) => setBody(`${body}${body && !body.endsWith(' ') ? ' ' : ''}@${e.target.value} `)}>
            <option value="" disabled>@ Mencionar</option>
            {members.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}
          </select>
          <button className="btn btn-primary">Comentar</button>
        </div>
      </form>
      )}
    </>
  )
}
