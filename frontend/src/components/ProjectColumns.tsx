import { useState, type ReactNode } from 'react'
import type { Project, Situation } from '../api.ts'
import { SITUATIONS, situationOf } from '../situation.ts'

export type Card = { id: number; project: Project; content: ReactNode }

/** Os projetos em colunas por situação. Arrastar pede a mudança; quem decide se pode é quem recebe. */
export default function ProjectColumns({ cards, closed, onMove, footer }: {
  cards: Card[]
  /** Mostra só os encerrados, que ficam fora por padrão */
  closed: boolean
  onMove: (card: Card, to: Situation) => void
  footer?: ReactNode
}) {
  const [over, setOver] = useState<Situation>()
  const shown = SITUATIONS.filter((s) => (closed ? s.key === 'encerrado' : s.key !== 'encerrado'))
  return (
    <div className="project-columns">
      {shown.map((column) => {
        const inside = cards.filter((c) => situationOf(c.project) === column.key)
        return (
          <section key={column.key} className={`project-column${over === column.key ? ' over' : ''}`} aria-label={column.name}
            onDragOver={(e) => { e.preventDefault(); setOver(column.key) }}
            onDragLeave={() => setOver(undefined)}
            onDrop={(e) => {
              e.preventDefault()
              setOver(undefined)
              const card = cards.find((c) => c.id === Number(e.dataTransfer.getData('text/plain')))
              if (card && situationOf(card.project) !== column.key) onMove(card, column.key)
            }}>
            <h4><span>{column.name}</span><span className="muted">{inside.length}</span></h4>
            {inside.map((card) => (
              <article key={card.id} className="project-card" draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', String(card.id))}>
                {card.content}
              </article>
            ))}
            {column.key === 'planejado' && footer}
          </section>
        )
      })}
    </div>
  )
}
