import { useState } from 'react'
import type { Column, Task, User } from '../api.ts'
import { day, plain } from '../format.ts'
import { dueState } from './Card.tsx'
import Icon from './Icon.tsx'
import UserAvatar from './UserAvatar.tsx'

type Props = { tasks: Task[]; columns: Column[]; members: User[]; onOpen: (id: number) => void; all?: Task[] }

const ORDER = { Alta: 0, Média: 1, Baixa: 2 }
const HEADS = ['Número', 'Título', 'Situação', 'Responsável', 'Prazo', 'Prioridade'] as const

/** As mesmas tarefas do quadro em linhas, ordenaveis por qualquer coluna. */
export default function ListView({ tasks, columns, members, onOpen, all = tasks }: Props) {
  const [sort, setSort] = useState<{ by: (typeof HEADS)[number]; up: boolean }>({ by: 'Número', up: true })
  const owner = (t: Task) => members.find((m) => m.id === t.assignee_id)?.name ?? ''
  const position = (t: Task) => columns.findIndex((c) => c.id === t.column_id)

  const value = (t: Task): string | number => {
    if (sort.by === 'Título') return plain(t.title)
    if (sort.by === 'Situação') return position(t)
    // Sem responsavel e sem prazo vao para o fim
    if (sort.by === 'Responsável') return plain(owner(t)) || '~'
    if (sort.by === 'Prazo') return t.due ?? '~'
    if (sort.by === 'Prioridade') return ORDER[t.priority]
    return t.id
  }
  const rows = [...tasks].sort((a, b) => {
    const [x, y] = [value(a), value(b)]
    return (x < y ? -1 : x > y ? 1 : 0) * (sort.up ? 1 : -1)
  })

  return (
    <div className="view-panel">
      <table className="list-view">
        <thead>
          <tr>
            {HEADS.map((head) => (
              <th key={head} aria-sort={sort.by === head ? (sort.up ? 'ascending' : 'descending') : undefined}>
                <button type="button" onClick={() => setSort({ by: head, up: sort.by === head ? !sort.up : true })}>
                  {head}{sort.by === head && <Icon name={sort.up ? 'arrow_upward' : 'arrow_downward'} size={14} />}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => {
            const done = !!t.done || position(t) === columns.length - 1
            const name = owner(t)
            return (
              <tr key={t.id} onClick={() => onOpen(t.id)}>
                <td>TH-{t.id}</td>
                <td>
                  <button type="button" className="link-button">{t.title}</button>
                  {t.parent_id && <small className="list-parent">Subtarefa de {all.find((p) => p.id === t.parent_id)?.title}</small>}
                </td>
                <td>{columns[position(t)]?.name}</td>
                <td>{name && <span className="list-person"><UserAvatar name={name} />{name}</span>}</td>
                <td>{t.due && <span className={`card-due ${dueState(t.due, done)[0]}`}>{day(t.due)}</span>}</td>
                <td>{t.priority}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {rows.length === 0 && <p className="muted view-empty">Nenhuma tarefa para mostrar.</p>}
    </div>
  )
}
