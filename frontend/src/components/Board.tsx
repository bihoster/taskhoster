import { useState, type DragEvent, type FormEvent } from 'react'
import type { Column, Label, Lane, Task, User } from '../api.ts'
import Card from './Card.tsx'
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
  labels: Label[]
  onDone: (id: number, done: boolean) => void
  members: User[]
  onOpen: (id: number) => void
  onMove: (id: number, columnId: number, laneId: number | null, beforeId: number | null) => void
  onMoveColumn: (id: number, index: number) => void
  onAdd: (title: string, columnId: number, laneId: number | null) => Promise<boolean>
}

// Tipos proprios no arrasto: arquivo ou texto vindo de fora nao move nada
const CARD = 'application/x-th-card'
const COLUMN = 'application/x-th-column'

export default function Board({ canManage, onRename, onDelete, canAdd, canMove, columns, lanes, tasks, labels, onDone, members, onOpen, onMove, onMoveColumn, onAdd }: Props) {
  const [adding, setAdding] = useState<string | null>(null)
  const [dragging, setDragging] = useState<number | null>(null)
  // Onde o cartao vai cair: a celula e o cartao que fica logo depois
  const [drop, setDrop] = useState<{ cell: string; before: number | null } | null>(null)

  async function add(event: FormEvent<HTMLFormElement>, columnId: number, laneId: number | null) {
    event.preventDefault()
    const form = event.currentTarget
    const title = String(new FormData(form).get('title')).trim()
    if (title && (await onAdd(title, columnId, laneId))) form.reset()
  }

  const stop = () => { setDragging(null); setDrop(null) }

  function over(event: DragEvent, cell: string, before: number | null) {
    event.preventDefault()
    event.stopPropagation()
    if (drop?.cell !== cell || drop.before !== before) setDrop({ cell, before })
  }

  // Na metade de cima do cartao solta antes dele; na de baixo, antes do proximo
  function overCard(event: DragEvent<HTMLElement>, cell: string, list: Task[], index: number) {
    if (!event.dataTransfer.types.includes(CARD)) return
    const box = event.currentTarget.getBoundingClientRect()
    const after = event.clientY > box.top + box.height / 2
    over(event, cell, list[index + (after ? 1 : 0)]?.id ?? null)
  }

  function release(event: DragEvent, column: Column, laneId: number | null, list: Task[]) {
    event.preventDefault()
    const movedColumn = Number(event.dataTransfer.getData(COLUMN))
    if (movedColumn) {
      if (movedColumn !== column.id) onMoveColumn(movedColumn, columns.findIndex((c) => c.id === column.id))
      return
    }
    const task = tasks.find((t) => t.id === Number(event.dataTransfer.getData(CARD)))
    const before = drop?.before ?? null
    stop()
    if (!task || before === task.id) return
    const index = list.findIndex((t) => t.id === task.id)
    // Soltar onde ja estava nao muda nada
    if (index >= 0 && (list[index + 1]?.id ?? null) === before) return
    onMove(task.id, column.id, laneId, before)
  }

  // Uma linha de colunas; com raias ha uma linha para cada uma
  const row = (laneId: number | null, inLane: Task[]) => (
    <div className="board">
      {columns.map((column, position) => {
        const inColumn = inLane.filter((t) => t.column_id === column.id)
        const cell = `${column.id}-${laneId}`
        const marker = drop?.cell === cell ? drop : null
        const done = columns.length > 1 && position === columns.length - 1
        return (
          <section
            key={column.id}
            className={marker ? 'column column-over' : 'column'}
            aria-label={column.name}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes(CARD)) over(e, cell, null)
              else if (e.dataTransfer.types.includes(COLUMN)) e.preventDefault()
            }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null) }}
            onDrop={(e) => release(e, column, laneId, inColumn)}
          >
            <header className="column-head" draggable={canManage}
              onDragStart={(e) => { e.dataTransfer.setData(COLUMN, String(column.id)); e.dataTransfer.effectAllowed = 'move' }}>
              <h2>{column.name}</h2>
              <span className="column-count">{inColumn.length}</span>
              {canManage && (
                <ItemMenu name={column.name}
                  onRename={() => onRename({ kind: 'column', id: column.id, name: column.name })}
                  onDelete={() => onDelete({ kind: 'column', id: column.id, name: column.name })}
                  onLeft={position > 0 ? () => onMoveColumn(column.id, position - 1) : undefined}
                  onRight={position < columns.length - 1 ? () => onMoveColumn(column.id, position + 1) : undefined} />
              )}
            </header>
            <div className="column-cards">
              {inColumn.map((t, index) => (
                <div key={t.id} className="card-slot">
                  {marker?.before === t.id && <div className="drop-line" />}
                  <div className={dragging === t.id ? 'card-wrap card-dragging' : 'card-wrap'}>
                    <Card task={t} owner={members.find((m) => m.id === t.assignee_id)} done={done || !!t.done} labels={labels} draggable={canMove}
                      onOpen={() => onOpen(t.id)}
                      onDragStart={(e) => { e.dataTransfer.setData(CARD, String(t.id)); e.dataTransfer.effectAllowed = 'move'; setDragging(t.id) }}
                      onDragEnd={stop}
                      onDragOver={(e) => overCard(e, cell, inColumn, index)} />
                    {canMove && (
                      <button type="button" className={t.done ? 'card-check on' : 'card-check'} aria-pressed={!!t.done}
                        aria-label={`${t.done ? 'Reabrir' : 'Concluir'} ${t.title}`} title={t.done ? 'Reabrir' : 'Concluir'}
                        onClick={() => onDone(t.id, !t.done)}>
                        <Icon name={t.done ? 'check_circle' : 'radio_button_unchecked'} size={18} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {marker && marker.before === null && <div className="drop-line" />}
            </div>
            {!canAdd ? null : adding === cell ? (
              <form className="composer" onSubmit={(e) => add(e, column.id, laneId)}>
                <textarea className="input" name="title" rows={2} maxLength={200} autoFocus aria-label="Título da tarefa" placeholder="Título da tarefa"
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setAdding(null)
                    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form!.requestSubmit() }
                  }} />
                <div>
                  <button type="submit" className="btn btn-primary btn-sm">Adicionar</button>
                  <button type="button" className="add" aria-label="Cancelar" onClick={() => setAdding(null)}><Icon name="close" size={18} /></button>
                </div>
              </form>
            ) : (
              <button type="button" className="add" onClick={() => setAdding(cell)}><Icon name="add" size={16} />Nova tarefa</button>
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
              {lane.id !== null && canManage && (
                <ItemMenu name={lane.name}
                  onRename={() => onRename({ kind: 'lane', id: lane.id!, name: lane.name })}
                  onDelete={() => onDelete({ kind: 'lane', id: lane.id!, name: lane.name })} />
              )}
            </summary>
            {row(lane.id, inLane)}
          </details>
        )
      })}
    </div>
  )
}
