import type { Label, Task, User } from '../api.ts'
import { isoToday, plain } from '../format.ts'
import ChipMenu from './ChipMenu.tsx'
import Icon from './Icon.tsx'

export type Filter = { text: string; assignee: number | null; due: string | null; priority: string | null; label: number | null }

export const NO_FILTER: Filter = { text: '', assignee: null, due: null, priority: null, label: null }

const DUE = [['late', 'Atrasadas'], ['today', 'Vencem hoje'], ['week', 'Próximos 7 dias'], ['none', 'Sem prazo']] as const

/** Quais tarefas aparecem no quadro. `lastColumn` e a coluna em que a tarefa ja terminou. */
export function filterTasks(tasks: Task[], filter: Filter, lastColumn?: number) {
  const term = plain(filter.text.trim())
  return tasks.filter((t) => {
    if (term && !plain(t.title).includes(term) && !`th-${t.id}`.includes(term)) return false
    if (filter.assignee !== null && t.assignee_id !== filter.assignee) return false
    if (filter.priority !== null && t.priority !== filter.priority) return false
    if (filter.label !== null && !t.label_ids?.includes(filter.label)) return false
    if (filter.due === 'none') return !t.due
    if (filter.due === null) return true
    if (!t.due) return false
    if (filter.due === 'late') return t.due < isoToday() && !t.done && t.column_id !== lastColumn
    if (filter.due === 'today') return t.due === isoToday()
    return t.due >= isoToday() && t.due <= isoToday(7)
  })
}

type Props = { filter: Filter; onChange: (filter: Filter) => void; userId: number; members: User[]; labels: Label[] }

export default function Filters({ filter, onChange, userId, members, labels }: Props) {
  const set = (change: Partial<Filter>) => onChange({ ...filter, ...change })
  const active = JSON.stringify(filter) !== JSON.stringify(NO_FILTER)
  const mine = filter.assignee === userId

  return (
    <div className="filters" role="search" aria-label="Filtros do quadro">
      <input className="input" type="search" aria-label="Filtrar por título ou número" placeholder="Filtrar tarefas"
        value={filter.text} onChange={(e) => set({ text: e.target.value })} />
      <button type="button" className={mine ? 'chip on' : 'chip'} aria-pressed={mine} onClick={() => set({ assignee: mine ? null : userId })}>
        <Icon name="person" size={16} /><span>Minhas tarefas</span>
      </button>
      <ChipMenu label="Responsável" value={filter.assignee} empty={filter.assignee === null} text={filter.assignee === null ? 'Responsável' : undefined}
        onChange={(assignee) => set({ assignee })}
        options={[{ value: null as number | null, label: 'Todos' }, ...members.map((m) => ({ value: m.id as number | null, label: m.name }))]} />
      <ChipMenu label="Prazo" value={filter.due} empty={filter.due === null} text={filter.due === null ? 'Prazo' : undefined}
        onChange={(due) => set({ due })}
        options={[{ value: null as string | null, label: 'Todos' }, ...DUE.map(([value, label]) => ({ value: value as string | null, label }))]} />
      <ChipMenu label="Prioridade" value={filter.priority} empty={filter.priority === null} text={filter.priority === null ? 'Prioridade' : undefined}
        onChange={(priority) => set({ priority })}
        options={[{ value: null as string | null, label: 'Todas' }, ...['Alta', 'Média', 'Baixa'].map((p) => ({ value: p as string | null, label: p }))]} />
      {labels.length > 0 && (
        <ChipMenu label="Etiqueta" value={filter.label} empty={filter.label === null} text={filter.label === null ? 'Etiqueta' : undefined}
          onChange={(label) => set({ label })}
          options={[{ value: null as number | null, label: 'Todas' }, ...labels.map((l) => ({ value: l.id as number | null, label: l.name }))]} />
      )}
      {active && (
        <button type="button" className="add" onClick={() => onChange(NO_FILTER)}><Icon name="close" size={16} />Limpar filtros</button>
      )}
    </div>
  )
}
