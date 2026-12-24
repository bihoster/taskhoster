import { useState } from 'react'
import { day, isoToday } from '../format.ts'
import Icon from './Icon.tsx'

// Contas em UTC para o dia nao mudar por causa do fuso da maquina
const iso = (year: number, month: number, date: number) => new Date(Date.UTC(year, month, date)).toISOString().slice(0, 10)
const SHORTCUTS: [string, number][] = [['Hoje', 0], ['Amanhã', 1], ['Em uma semana', 7]]

/** Atalhos e o mes a vista para escolher o prazo. */
export default function Calendar({ value, onPick, clearText = 'Tirar prazo' }: { value: string | null; onPick: (date: string | null) => void; clearText?: string }) {
  const today = isoToday()
  const [year, month] = (value ?? today).split('-').map(Number)
  const [shown, setShown] = useState({ year, month: month - 1 })

  const first = new Date(Date.UTC(shown.year, shown.month, 1))
  const length = new Date(Date.UTC(shown.year, shown.month + 1, 0)).getUTCDate()
  const title = first.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const move = (step: number) => {
    const next = new Date(Date.UTC(shown.year, shown.month + step, 1))
    setShown({ year: next.getUTCFullYear(), month: next.getUTCMonth() })
  }

  return (
    <div className="calendar">
      <div className="calendar-shortcuts">
        {SHORTCUTS.map(([label, days]) => (
          <button key={label} type="button" className="btn btn-secondary btn-sm" onClick={() => onPick(isoToday(days))}>{label}</button>
        ))}
      </div>
      <div className="calendar-head">
        <button type="button" className="add" aria-label="Mês anterior" onClick={() => move(-1)}><Icon name="chevron_left" size={18} /></button>
        <strong>{title}</strong>
        <button type="button" className="add" aria-label="Próximo mês" onClick={() => move(1)}><Icon name="chevron_right" size={18} /></button>
      </div>
      <div className="calendar-grid">
        {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((w, i) => <span key={i} aria-hidden="true">{w}</span>)}
        {Array.from({ length }, (_, i) => {
          const date = iso(shown.year, shown.month, i + 1)
          return (
            <button key={date} type="button" style={i === 0 ? { gridColumnStart: first.getUTCDay() + 1 } : undefined}
              className={date === today ? 'today' : undefined} aria-label={day(date)} aria-pressed={date === value}
              onClick={() => onPick(date)}>{i + 1}</button>
          )
        })}
      </div>
      {value && (
        <button type="button" className="chip-option" onClick={() => onPick(null)}>
          <Icon name="event_busy" size={16} /><span>{clearText}</span>
        </button>
      )}
    </div>
  )
}
