import { useState, type PointerEvent } from 'react'
import type { Lane, Task } from '../api.ts'
import { day, isoToday } from '../format.ts'

type Dates = { start?: string; due: string }
type Props = { tasks: Task[]; lanes: Lane[]; canEdit: boolean; onOpen: (id: number) => void; onChange: (id: number, dates: Dates) => void }
type Drag = { id: number; mode: 'move' | 'start' | 'end'; x: number; days: number }

const DAY = 86400000
// Contas em UTC para o dia nao mudar por causa do fuso da maquina
const number = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY
const iso = (value: number) => new Date(value * DAY).toISOString().slice(0, 10)
const ZOOM = { Semanas: 30, Meses: 9 }

/** Onde a barra comeca e termina. Sem data de inicio, vale o dia em que a tarefa nasceu. */
export function span(task: Task): [number, number] | null {
  if (!task.due) return null
  const end = number(task.due)
  const start = number(task.start ?? task.created_at?.slice(0, 10) ?? task.due)
  return [Math.min(start, end), end]
}

/** Uma linha por tarefa, com a barra do inicio ao prazo. Arrastar muda as datas. */
export default function Timeline({ tasks, lanes, canEdit, onOpen, onChange }: Props) {
  const [zoom, setZoom] = useState<keyof typeof ZOOM>('Semanas')
  const [drag, setDrag] = useState<Drag>()
  const width = ZOOM[zoom]
  const today = number(isoToday())

  const spans = tasks.map(span).filter((s) => s !== null)
  // Comeca num domingo, com folga antes e depois
  let first = Math.min(today - 14, ...spans.map((s) => s[0] - 7))
  first -= new Date(first * DAY).getUTCDay()
  const last = Math.max(today + 60, ...spans.map((s) => s[1] + 21))
  const total = last - first + 1
  const marks = Array.from({ length: total }, (_, i) => first + i).filter((d) => {
    const date = new Date(d * DAY)
    return zoom === 'Semanas' ? date.getUTCDay() === 0 : date.getUTCDate() === 1
  })
  const label = (d: number) => new Date(d * DAY).toLocaleDateString('pt-BR',
    zoom === 'Semanas' ? { day: '2-digit', month: 'short', timeZone: 'UTC' } : { month: 'short', year: '2-digit', timeZone: 'UTC' })

  /** Datas da barra ja contando o arrasto em curso. */
  function shown(task: Task): [number, number] | null {
    const s = span(task)
    if (!s || drag?.id !== task.id) return s
    if (drag.mode === 'move') return [s[0] + drag.days, s[1] + drag.days]
    if (drag.mode === 'start') return [Math.min(s[0] + drag.days, s[1]), s[1]]
    return [s[0], Math.max(s[1] + drag.days, s[0])]
  }

  function press(event: PointerEvent, task: Task, mode: Drag['mode']) {
    if (!canEdit || event.button !== 0) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    setDrag({ id: task.id, mode, x: event.clientX, days: 0 })
  }

  function move(event: PointerEvent) {
    if (!drag) return
    const days = Math.round((event.clientX - drag.x) / width)
    if (days !== drag.days) setDrag({ ...drag, days })
  }

  function release(task: Task) {
    if (!drag || drag.id !== task.id) return
    const next = shown(task)!
    setDrag(undefined)
    // Soltar sem sair do lugar e um clique: abre a tarefa
    if (!drag.days) return onOpen(task.id)
    onChange(task.id, { start: iso(next[0]), due: iso(next[1]) })
  }

  const groups = lanes.length
    ? [...lanes.map((l) => ({ id: l.id as number | null, name: l.name })), { id: null, name: 'Sem raia' }]
    : [{ id: undefined as number | null | undefined, name: '' }]

  // Cada subtarefa vem logo depois da principal, quando as duas estao no mesmo grupo
  const nested = (list: Task[]) => {
    const ids = new Set(list.map((t) => t.id))
    return list.filter((t) => !t.parent_id || !ids.has(t.parent_id))
      .flatMap((t) => [t, ...list.filter((child) => child.parent_id === t.id)])
  }

  const row = (task: Task) => {
    const s = shown(task)
    return (
      <div key={task.id} data-task={task.id} className="time-row">
        <button type="button" className={task.parent_id ? 'time-name child' : 'time-name'} title={task.title} onClick={() => onOpen(task.id)}>
          <small>TH-{task.id}</small><span>{task.title}</span>
        </button>
        <div className="time-track" style={{ width: total * width }}
          onClick={(e) => {
            // Tarefa sem prazo: clicar na linha marca o prazo naquele dia
            if (task.due || !canEdit || e.target !== e.currentTarget) return
            onChange(task.id, { due: iso(first + Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / width)) })
          }}>
          {s && (
            <div className={task.done ? 'time-bar done' : s[1] < today ? 'time-bar late' : 'time-bar'}
              style={{ left: (s[0] - first) * width, width: (s[1] - s[0] + 1) * width }}>
              <button type="button" className="time-body" aria-label={`${task.title}: de ${day(iso(s[0]))} a ${day(iso(s[1]))}`}
                title={`${day(iso(s[0]))} a ${day(iso(s[1]))}`}
                onPointerDown={(e) => press(e, task, 'move')} onPointerMove={move} onPointerUp={() => release(task)} onPointerCancel={() => setDrag(undefined)}
                // Teclado nao gera evento de ponteiro
                onClick={(e) => (!canEdit || e.detail === 0) && onOpen(task.id)} />
              {canEdit && (['start', 'end'] as const).map((edge) => (
                <span key={edge} className={`time-edge ${edge}`} onPointerDown={(e) => press(e, task, edge)}
                  onPointerMove={move} onPointerUp={() => release(task)} onPointerCancel={() => setDrag(undefined)} />
              ))}
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="view-panel timeline">
      <div className="time-tools" role="group" aria-label="Escala">
        {(Object.keys(ZOOM) as (keyof typeof ZOOM)[]).map((z) => (
          <button key={z} type="button" className={zoom === z ? 'btn btn-secondary btn-sm' : 'btn btn-ghost btn-sm'}
            aria-pressed={zoom === z} onClick={() => setZoom(z)}>{z}</button>
        ))}
        {tasks.some((t) => !t.due) && canEdit && <span className="muted">Tarefa sem prazo: clique na linha dela para marcar.</span>}
        <ul className="time-legend" aria-label="Cores das barras">
          <li className="open">No prazo</li>
          <li className="late">Atrasada</li>
          <li className="done">Concluída</li>
        </ul>
      </div>
      <div className="time-scroll" ref={(el) => {
        // Abre mostrando os dias em volta de hoje
        if (el && !el.dataset.placed) { el.dataset.placed = 'yes'; el.scrollLeft = (today - first - 7) * width }
      }}>
        <div className="time-grid" style={{ '--today': `${(today - first) * width + width / 2}px` } as object}>
          <div className="time-row time-header">
            <span className="time-name">Tarefa</span>
            <div className="time-track" style={{ width: total * width }}>
              {marks.map((d) => <span key={d} style={{ left: (d - first) * width }}>{label(d)}</span>)}
            </div>
          </div>
          {groups.map((group) => {
            const inGroup = group.id === undefined ? tasks : tasks.filter((t) => t.lane_id === group.id)
            return (
              <div key={group.id ?? 'sem'}>
                {group.name && <div className="time-group"><strong>{group.name} <span>{inGroup.length}</span></strong></div>}
                {nested(inGroup).map(row)}
              </div>
            )
          })}
          {tasks.length === 0 && <p className="muted view-empty">Nenhuma tarefa para mostrar.</p>}
        </div>
      </div>
    </div>
  )
}
