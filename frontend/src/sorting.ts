import type { Task } from './api.ts'
import { plain } from './format.ts'

export const SORTS = [['due', 'Prazo'], ['priority', 'Prioridade'], ['title', 'Título'], ['newest', 'Mais novos primeiro']] as const
export type SortKey = (typeof SORTS)[number][0]

const PRIORITY_ORDER = { Alta: 0, Média: 1, Baixa: 2 }

export function sortTasks(tasks: Task[], by: SortKey) {
  const value = (t: Task): string | number => {
    if (by === 'title') return plain(t.title)
    if (by === 'priority') return PRIORITY_ORDER[t.priority]
    if (by === 'newest') return -t.id
    // Sem prazo vai para o fim
    return t.due ?? '~'
  }
  return [...tasks].sort((a, b) => {
    const [x, y] = [value(a), value(b)]
    return x < y ? -1 : x > y ? 1 : 0
  })
}

/** O menor conjunto de "poe este antes daquele" que leva a ordem atual ate a desejada. */
export function orderMoves(current: number[], desired: number[]) {
  const now = [...current]
  const moves: { id: number; before_id: number }[] = []
  desired.forEach((id, index) => {
    if (now[index] === id) return
    moves.push({ id, before_id: now[index] })
    now.splice(now.indexOf(id), 1)
    now.splice(index, 0, id)
  })
  return moves
}
