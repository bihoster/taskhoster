import type { ReactNode } from 'react'
import type { Project } from '../api.ts'
import { SITUATIONS, situationOf } from '../situation.ts'

export type Card = { id: number; project: Project; content: ReactNode }

/** Os projetos em colunas por situação, que vem dos cartões de cada um. */
export default function ProjectColumns({ cards, footer }: { cards: Card[]; footer?: ReactNode }) {
  return (
    <div className="project-columns">
      {SITUATIONS.map((column) => {
        const inside = cards.filter((c) => situationOf(c.project) === column.key)
        return (
          <section key={column.key} className="project-column" aria-label={column.name}>
            <h4><span>{column.name}</span><span className="muted">{inside.length}</span></h4>
            {inside.map((card) => <article key={card.id} className="project-card">{card.content}</article>)}
            {column.key === 'planejado' && footer}
          </section>
        )
      })}
    </div>
  )
}
