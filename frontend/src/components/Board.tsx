import { useState, type FormEvent } from 'react'
import type { Column, Task, User } from '../api.ts'
import { day, initials } from '../format.ts'
import Icon from './Icon.tsx'

type Props = {
  canAdd: boolean
  canMove: boolean
  columns: Column[]
  tasks: Task[]
  members: User[]
  onOpen: (id: number) => void
  onMove: (id: number, columnId: number) => void
  onAdd: (title: string, columnId: number) => Promise<boolean>
}

export default function Board({ canAdd, canMove, columns, tasks, members, onOpen, onMove, onAdd }: Props) {
  const [adding, setAdding] = useState<number | null>(null)

  async function add(event: FormEvent<HTMLFormElement>, columnId: number) {
    event.preventDefault()
    const form = event.currentTarget
    const title = String(new FormData(form).get('title')).trim()
    if (title && (await onAdd(title, columnId))) form.reset()
  }

  return (
    <div className="board">
      {columns.map((column) => {
        const inColumn = tasks.filter((t) => t.column_id === column.id)
        return (
          <section
            key={column.id}
            className="column"
            aria-label={column.name}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const id = Number(e.dataTransfer.getData('text/plain'))
              if (tasks.some((t) => t.id === id && t.column_id !== column.id)) onMove(id, column.id)
            }}
          >
            <h2>{column.name} <span>{inColumn.length}</span></h2>
            {inColumn.map((t) => {
              const owner = members.find((m) => m.id === t.assignee_id)
              return (
                <button
                  key={t.id}
                  className="card"
                  draggable={canMove}
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', String(t.id))}
                  onClick={() => onOpen(t.id)}
                >
                  <small>TH-{t.id}</small>
                  <strong>{t.title}</strong>
                  <span className="meta">
                    <em className={`priority ${t.priority === 'Alta' ? 'high' : ''}`}>{t.priority}</em>
                    {t.due && <span className="due"><Icon name="event" size={14} />{day(t.due).slice(0, 5)}</span>}
                    {owner && <span className="avatar" title={owner.name}>{initials(owner.name)}</span>}
                  </span>
                </button>
              )
            })}
            {!canAdd ? null : adding === column.id ? (
              <form onSubmit={(e) => add(e, column.id)}>
                <input className="input" name="title" aria-label="Título da tarefa" placeholder="Título e Enter" maxLength={200} autoFocus
                  onKeyDown={(e) => e.key === 'Escape' && setAdding(null)} />
              </form>
            ) : (
              <button className="add" onClick={() => setAdding(column.id)}><Icon name="add" size={16} />Nova tarefa</button>
            )}
          </section>
        )
      })}
    </div>
  )
}
