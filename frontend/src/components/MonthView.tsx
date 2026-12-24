import { useState } from 'react'
import type { Task } from '../api.ts'
import { day, isoToday } from '../format.ts'
import Icon from './Icon.tsx'

const WEEK = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

/** As tarefas com prazo espalhadas pelo mes. */
export default function MonthView({ tasks, onOpen }: { tasks: Task[]; onOpen: (id: number) => void }) {
  const today = isoToday()
  const [shown, setShown] = useState(() => ({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 }))
  // Contas em UTC para o dia nao mudar por causa do fuso da maquina
  const first = new Date(Date.UTC(shown.year, shown.month, 1))
  const length = new Date(Date.UTC(shown.year, shown.month + 1, 0)).getUTCDate()
  const title = first.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const move = (step: number) => {
    const next = new Date(Date.UTC(shown.year, shown.month + step, 1))
    setShown({ year: next.getUTCFullYear(), month: next.getUTCMonth() })
  }
  const without = tasks.filter((t) => !t.due).length

  return (
    <div className="view-panel month-view">
      <div className="month-head">
        <button type="button" className="add" aria-label="Mês anterior" onClick={() => move(-1)}><Icon name="chevron_left" /></button>
        <h2>{title}</h2>
        <button type="button" className="add" aria-label="Próximo mês" onClick={() => move(1)}><Icon name="chevron_right" /></button>
        {without > 0 && <span className="muted">{without} sem prazo, fora do calendário</span>}
      </div>
      <div className="month-grid">
        {WEEK.map((w) => <span key={w} className="month-week">{w}</span>)}
        {Array.from({ length }, (_, i) => {
          const date = new Date(Date.UTC(shown.year, shown.month, i + 1)).toISOString().slice(0, 10)
          return (
            <div key={date} className={date === today ? 'month-day today' : 'month-day'}
              style={i === 0 ? { gridColumnStart: first.getUTCDay() + 1 } : undefined} aria-label={day(date)} role="group">
              <small>{i + 1}</small>
              {tasks.filter((t) => t.due === date).map((t) => (
                <button key={t.id} type="button" className={t.done ? 'month-task done' : 'month-task'} title={t.title} onClick={() => onOpen(t.id)}>
                  {t.title}
                </button>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
