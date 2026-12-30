import { useState, type DragEvent } from 'react'
import type { Column, Label, Lane, Task, TaskChange, User } from '../api.ts'
import type { SortKey } from '../sorting.ts'
import Card from './Card.tsx'
import CardItems, { type CardChecklist } from './CardItems.tsx'
import Composer from './Composer.tsx'
import Icon from './Icon.tsx'
import ItemMenu from './ItemMenu.tsx'
import QuickEdit from './QuickEdit.tsx'

export type BoardItem = { kind: 'column' | 'lane'; id: number; name: string }

type Props = {
  canManage: boolean
  onRename: (item: BoardItem) => void
  onDelete: (item: BoardItem) => void
  onTimed?: (column: Column) => void
  canAdd: boolean
  canMove: boolean
  columns: Column[]
  lanes: Lane[]
  tasks: Task[]
  labels: Label[]
  onDone: (id: number, done: boolean) => void
  onChange: (id: number, change: TaskChange) => void
  /** Todas as tarefas do projeto, sem o filtro */
  all: Task[]
  members: User[]
  onOpen: (id: number) => void
  onMove: (id: number, columnId: number, laneId: number | null, beforeId: number | null) => void
  onMoveColumn: (id: number, index: number) => void
  onAdd: (columnId: number, laneId: number | null) => void
  onQuickAdd: (columnId: number, laneId: number | null, title: string) => Promise<boolean>
  onAddList?: (name: string) => Promise<boolean>
  onMoveAll: (columnId: number, target: number) => void
  onSort: (columnId: number, by: SortKey) => void
  onCopyColumn: (column: Column) => void
  onArchiveAll: (column: Column) => void
  /** Cartoes marcados no modo de selecao */
  marked?: number[]
  /** Para abrir o checklist no proprio cartao */
  checklist?: CardChecklist
}

// Tipos proprios no arrasto: arquivo ou texto vindo de fora nao move nada
const CARD = 'application/x-th-card'
const COLUMN = 'application/x-th-column'

export default function Board({ canManage, onRename, onDelete, onTimed, canAdd, canMove, columns, lanes, tasks, labels, onDone, onChange, all, members, onOpen, onMove, onMoveColumn, onAdd, onQuickAdd, onAddList, onMoveAll, onSort, onCopyColumn, onArchiveAll, marked, checklist }: Props) {
  const [dragging, setDragging] = useState<number | null>(null)
  // Cartoes com os itens do checklist a mostra
  const [expanded, setExpanded] = useState<number[]>([])
  // Onde o cartao vai cair: a celula e o cartao que fica logo depois
  const [drop, setDrop] = useState<{ cell: string; before: number | null } | null>(null)

  const lastColumn = columns.at(-1)?.id
  const finished = (t: Task) => !!t.done || t.column_id === lastColumn
  // Feitas e total de subtarefas
  const subtasks = (id: number): [number, number] => {
    const children = all.filter((t) => t.parent_id === id && !t.archived)
    return [children.filter(finished).length, children.length]
  }
  const blocked = (task: Task) => !finished(task) && all.some((t) => task.depends?.includes(t.id) && !finished(t))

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

  const header = (column: Column, position: number, count: number, laneId: number | null) => (
    <header className="column-head" draggable={canManage}
      onDragStart={(e) => { e.dataTransfer.setData(COLUMN, String(column.id)); e.dataTransfer.effectAllowed = 'move' }}>
      <h2>{column.name}</h2>
      {column.timed && <span className="column-timed" title="O tempo conta nesta coluna"><Icon name="timer" size={14} /></span>}
      <span className="column-count">{count}</span>
      {(canManage || canAdd || canMove) && (
        <ItemMenu name={column.name}
          targets={columns.filter((c) => c.id !== column.id)}
          onMoveAll={canMove && count > 0 ? (target) => onMoveAll(column.id, target) : undefined}
          onSort={canMove && count > 1 ? (by) => onSort(column.id, by) : undefined}
          onArchiveAll={canMove && count > 0 ? () => onArchiveAll(column) : undefined}
          onAdd={canAdd ? () => onAdd(column.id, laneId) : undefined}
          onRename={canManage ? () => onRename({ kind: 'column', id: column.id, name: column.name }) : undefined}
          onCopy={canManage && canAdd ? () => onCopyColumn(column) : undefined}
          onDelete={canManage ? () => onDelete({ kind: 'column', id: column.id, name: column.name }) : undefined}
          timed={canManage && onTimed ? { on: !!column.timed, toggle: () => onTimed(column) } : undefined}
          onLeft={canManage && position > 0 ? () => onMoveColumn(column.id, position - 1) : undefined}
          onRight={canManage && position < columns.length - 1 ? () => onMoveColumn(column.id, position + 1) : undefined} />
      )}
    </header>
  )

  const addList = onAddList && (
    <div className="column-new">
      <Composer label="Adicionar outra lista" placeholder="Nome da lista" submit="Adicionar lista" maxLength={60} onAdd={onAddList} />
    </div>
  )

  // Uma linha de colunas; com raias ha uma linha para cada uma, e os nomes ficam so no topo
  const row = (laneId: number | null, inLane: Task[], laneName?: string) => (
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
            {laneName === undefined && header(column, position, inColumn.length, laneId)}
            <div className="column-cards">
              {inColumn.map((t, index) => (
                <div key={t.id} className="card-slot">
                  {marker?.before === t.id && <div className="drop-line" />}
                  <div className={['card-wrap', dragging === t.id && 'card-dragging', checklist && !!t.check_total && expanded.includes(t.id) && 'expanded'].filter(Boolean).join(' ')}
                    style={{ '--check-top': `${8 + (t.parent_id ? 20 : 0) + (labels.some((l) => t.label_ids?.includes(l.id)) ? 14 : 0)}px` } as object}>
                    <Card task={t} owners={members.filter((m) => t.assignee_ids.includes(m.id))} done={done || !!t.done} labels={labels} draggable={canMove} marked={marked?.includes(t.id)}
                      onOpen={() => onOpen(t.id)} subtasks={subtasks(t.id)} blocked={blocked(t)} itemsOpen={expanded.includes(t.id)}
                      onItems={checklist && !marked ? () => setExpanded((list) => (list.includes(t.id) ? list.filter((id) => id !== t.id) : [...list, t.id])) : undefined}
                      parent={t.parent_id ? all.find((p) => p.id === t.parent_id)?.title : undefined}
                      onDragStart={(e) => { e.dataTransfer.setData(CARD, String(t.id)); e.dataTransfer.effectAllowed = 'move'; setDragging(t.id) }}
                      onDragEnd={stop}
                      onDragOver={(e) => overCard(e, cell, inColumn, index)} />
                    {checklist && !!t.check_total && expanded.includes(t.id) && (
                      <CardItems taskId={t.id} done={t.check_done ?? 0} total={t.check_total} canEdit={canMove} {...checklist} />
                    )}
                    {canMove && <QuickEdit task={t} members={members} onChange={(change) => onChange(t.id, change)} />}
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
            {canAdd && (
              <Composer label="Adicionar um cartão" placeholder={`Título do cartão em ${column.name}${laneName ? `, raia ${laneName}` : ''}`}
                submit="Adicionar cartão" maxLength={200} onAdd={(title) => onQuickAdd(column.id, laneId, title)} />
            )}
          </section>
        )
      })}
      {laneName === undefined && addList}
    </div>
  )

  if (!lanes.length) return row(null, tasks)
  const groups = [...lanes, { id: null, name: 'Sem raia' }]
  return (
    <div className="lanes">
      <div className="board board-heads">
        {columns.map((column, position) => (
          <section key={column.id} className="column" aria-label={`Coluna ${column.name}`}
            onDragOver={(e) => { if (e.dataTransfer.types.includes(COLUMN)) e.preventDefault() }}
            onDrop={(e) => { if (e.dataTransfer.types.includes(COLUMN)) release(e, column, null, []) }}>
            {header(column, position, tasks.filter((t) => t.column_id === column.id).length, null)}
          </section>
        ))}
        {addList}
      </div>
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
            {row(lane.id, inLane, lane.name)}
          </details>
        )
      })}
    </div>
  )
}
