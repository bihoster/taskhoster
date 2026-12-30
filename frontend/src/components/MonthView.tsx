import { useState, type DragEvent } from 'react'
import type { Task, TaskChange, User } from '../api.ts'
import { day, isoToday } from '../format.ts'
import { PRIORITY } from './Card.tsx'
import Icon from './Icon.tsx'
import Avatars from './Avatars.tsx'

const WEEK = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const DRAG = 'application/x-taskhoster-due'

type Props = {
  tasks: Task[]
  members?: User[]
  doneColumn?: number
  onOpen: (id: number) => void
  // Com isto, arrastar muda o prazo
  onChange?: (id: number, change: TaskChange) => void
}

/** As tarefas com prazo no mês; arrastar para outro dia muda o prazo. */
export default function MonthView({ tasks, members = [], doneColumn, onOpen, onChange }: Props) {
  // Dia aberto para mostrar tudo
  const [expanded, setExpanded] = useState('')
  const [over, setOver] = useState<string>()
  const [tray, setTray] = useState(false)
  const today = isoToday()
  const month = () => ({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 })
  const [shown, setShown] = useState(month)
  // Contas em UTC para o dia nao mudar por causa do fuso da maquina
  const first = new Date(Date.UTC(shown.year, shown.month, 1))
  const length = new Date(Date.UTC(shown.year, shown.month + 1, 0)).getUTCDate()
  const title = first.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const move = (step: number) => {
    const next = new Date(Date.UTC(shown.year, shown.month + step, 1))
    setShown({ year: next.getUTCFullYear(), month: next.getUTCMonth() })
  }
  // Semanas inteiras, com o fim do mes anterior e o comeco do proximo
  const before = first.getUTCDay()
  const days = Array.from({ length: Math.ceil((before + length) / 7) * 7 }, (_, i) =>
    new Date(Date.UTC(shown.year, shown.month, i + 1 - before)).toISOString().slice(0, 10))

  const isDone = (t: Task) => !!t.done || t.column_id === doneColumn
  const without = tasks.filter((t) => !t.due && !isDone(t))

  // Onde se pode soltar; "" e a bandeja sem prazo
  const target = (due: string) => onChange && {
    onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); setOver(due) } },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(undefined) },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      setOver(undefined)
      const task = tasks.find((t) => t.id === Number(e.dataTransfer.getData(DRAG)))
      if (task && (task.due ?? '') !== due) onChange(task.id, { due: due || null })
    },
  }

  function item(t: Task) {
    const done = isDone(t)
    const state = done ? 'done' : t.due && t.due < today ? 'late' : ''
    const owners = members.filter((m) => t.assignee_ids.includes(m.id)).map((m) => m.name)
    const [icon, level] = PRIORITY[t.priority]
    return (
      <button key={t.id} data-task={t.id} type="button" className={`month-task ${state}`} aria-label={t.title} draggable={!!onChange}
        title={`TH-${t.id} ${t.title}${owners.length ? ` - ${owners.join(', ')}` : ''}`} onClick={() => onOpen(t.id)}
        onDragStart={(e) => { e.dataTransfer.setData(DRAG, String(t.id)); e.dataTransfer.effectAllowed = 'move' }}>
        <span className={`card-priority ${level}`}><Icon name={done ? 'check_circle' : icon} size={14} /></span>
        <span className="month-title">{t.title}</span>
        {owners.length > 0 && <Avatars names={owners} />}
      </button>
    )
  }

  return (
    <div className="view-panel month-view">
      <div className="month-head">
        <button type="button" className="add" aria-label="Mês anterior" onClick={() => move(-1)}><Icon name="chevron_left" /></button>
        <h2>{title}</h2>
        <button type="button" className="add" aria-label="Próximo mês" onClick={() => move(1)}><Icon name="chevron_right" /></button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShown(month())}>Hoje</button>
        {onChange && <span className="muted month-tip">Arraste uma tarefa para mudar o prazo</span>}
        {without.length > 0 && (
          <button type="button" className="btn btn-secondary btn-sm month-toggle" aria-expanded={tray} onClick={() => setTray(!tray)}>
            <Icon name="event_note" size={16} />{without.length} sem prazo
          </button>
        )}
      </div>
      <div className={tray ? 'month-body with-tray' : 'month-body'}>
        <div className="month-grid">
          {WEEK.map((w) => <span key={w} className="month-week">{w}</span>)}
          {days.map((date, i) => {
            const all = tasks.filter((t) => t.due === date)
            const open = expanded === date
            const list = open || all.length <= 4 ? all : all.slice(0, 3)
            const classes = ['month-day', date === today && 'today', Number(date.slice(5, 7)) - 1 !== shown.month && 'outside',
              (i % 7 === 0 || i % 7 === 6) && 'weekend', over === date && 'over'].filter(Boolean).join(' ')
            return (
              <div key={date} className={classes} aria-label={day(date)} role="group" {...target(date)}>
                <small>{Number(date.slice(8))}</small>
                {list.map(item)}
                {all.length > 4 && (
                  <button type="button" className="month-more" onClick={() => setExpanded(open ? '' : date)}>
                    {open ? 'mostrar menos' : `mais ${all.length - list.length}`}
                  </button>
                )}
              </div>
            )
          })}
        </div>
        {tray && (
          <aside className={over === '' ? 'month-tray over' : 'month-tray'} aria-label="Sem prazo" {...target('')}>
            <strong>Sem prazo</strong>
            {without.length === 0 ? <p className="muted">Todas têm prazo.</p> : without.map(item)}
          </aside>
        )}
      </div>
    </div>
  )
}
