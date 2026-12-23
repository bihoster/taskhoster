import { useState, type FormEvent } from 'react'
import type { Column, Lane, Task, User } from '../api.ts'
import { day, initials } from '../format.ts'
import Icon from './Icon.tsx'
import ItemMenu from './ItemMenu.tsx'

export type BoardItem = { kind: 'column' | 'lane'; id: number; name: string }

type Props = {
  canManage: boolean
  onRename: (item: BoardItem) => void
  onDelete: (item: BoardItem) => void
  canAdd: boolean
  canMove: boolean
  columns: Column[]
  lanes: Lane[]
  tasks: Task[]
  members: User[]
  onOpen: (id: number) => void
  onMove: (id: number, columnId: number, laneId: number | null) => void
  onAdd: (title: string, columnId: number, laneId: number | null) => Promise<boolean>
}

export default function Board({ canManage, onRename, onDelete, canAdd, canMove, columns, lanes, tasks, members, onOpen, onMove, onAdd }: Props) {
  const [adding, setAdding] = useState<string | null>(null)

  async function add(event: FormEvent<HTMLFormElement>, columnId: number, laneId: number | null) {
    event.preventDefault()
    const form = event.currentTarget
    const title = String(new FormData(form).get('title')).trim()
    if (title && (await onAdd(title, columnId, laneId))) form.reset()
  }

  const menu = (item: BoardItem) => canManage && (
    <ItemMenu name={item.name} onRename={() => onRename(item)} onDelete={() => onDelete(item)} />
  )

  // Uma linha de colunas; com raias ha uma linha para cada uma
  const row = (laneId: number | null, inLane: Task[]) => (
    <div className="board">
      {columns.map((column) => {
        const inColumn = inLane.filter((t) => t.column_id === column.id)
        const cell = `${column.id}-${laneId}`
        return (
          <section
            key={column.id}
            className="column"
            aria-label={column.name}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const id = Number(e.dataTransfer.getData('text/plain'))
              const task = tasks.find((t) => t.id === id)
              if (task && (task.column_id !== column.id || task.lane_id !== laneId)) onMove(id, column.id, laneId)
            }}
          >
            <h2>{column.name} <span>{inColumn.length}</span>{menu({ kind: 'column', id: column.id, name: column.name })}</h2>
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
            {!canAdd ? null : adding === cell ? (
              <form onSubmit={(e) => add(e, column.id, laneId)}>
                <input className="input" name="title" aria-label="Título da tarefa" placeholder="Título e Enter" maxLength={200} autoFocus
                  onKeyDown={(e) => e.key === 'Escape' && setAdding(null)} />
              </form>
            ) : (
              <button className="add" onClick={() => setAdding(cell)}><Icon name="add" size={16} />Nova tarefa</button>
            )}
          </section>
        )
      })}
    </div>
  )

  if (!lanes.length) return row(null, tasks)
  const groups = [...lanes, { id: null, name: 'Sem raia' }]
  return (
    <div className="lanes">
      {groups.map((lane) => {
        const inLane = tasks.filter((t) => t.lane_id === lane.id)
        return (
          <details key={lane.id ?? 'sem'} className="lane" open>
            <summary>
              {lane.name} <span>{inLane.length}</span>
              {lane.id !== null && menu({ kind: 'lane', id: lane.id, name: lane.name })}
            </summary>
            {row(lane.id, inLane)}
          </details>
        )
      })}
    </div>
  )
}
