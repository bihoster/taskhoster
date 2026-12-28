import type { Label, Task, User } from '../api.ts'
import { isoToday, plain } from '../format.ts'
import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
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
  const { open, setOpen, containerRef, triggerRef } = useDropdownMenu()
  const set = (change: Partial<Filter>) => onChange({ ...filter, ...change })
  // O texto fica a vista; a conta e so do que esta escondido no painel
  const count = [filter.assignee, filter.due, filter.priority, filter.label].filter((v) => v !== null).length

  const field = (name: string, value: string | number | null, pick: (value: string) => void, options: [string | number, string][], all = 'Todos') => (
    <label className="filter-field">
      <span>{name}</span>
      <select className="input" value={value ?? ''} onChange={(e) => pick(e.target.value)}>
        <option value="">{all}</option>
        {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
      </select>
    </label>
  )

  return (
    <div className="filters" role="search" aria-label="Filtros do quadro">
      <input className="input" type="search" aria-label="Filtrar por título ou número" placeholder="Filtrar tarefas"
        value={filter.text} onChange={(e) => set({ text: e.target.value })} />
      <div ref={containerRef} className="filter-box">
        <button ref={triggerRef} type="button" className="btn btn-secondary btn-sm" aria-haspopup="true" aria-expanded={open} title="Filtrar" onClick={() => setOpen((v) => !v)}>
          <Icon name="filter_list" size={16} /><span className="wide-text">Filtrar</span>{count > 0 && ` (${count})`}
        </button>
        {open && (
          <div className="filter-panel">
            <label className="filter-check">
              <input type="checkbox" checked={filter.assignee === userId} onChange={(e) => set({ assignee: e.target.checked ? userId : null })} />
              Só minhas tarefas
            </label>
            {field('Responsável', filter.assignee, (v) => set({ assignee: v ? Number(v) : null }), members.map((m) => [m.id, m.name]))}
            {field('Prazo', filter.due, (v) => set({ due: v || null }), DUE.map(([value, text]) => [value, text]))}
            {field('Prioridade', filter.priority, (v) => set({ priority: v || null }), ['Alta', 'Média', 'Baixa'].map((v) => [v, v]), 'Todas')}
            {labels.length > 0 && field('Etiqueta', filter.label, (v) => set({ label: v ? Number(v) : null }), labels.map((l) => [l.id, l.name]), 'Todas')}
          </div>
        )}
      </div>
      {(count > 0 || filter.text) && (
        <button type="button" className="add" onClick={() => onChange(NO_FILTER)}><Icon name="close" size={16} />Limpar filtros</button>
      )}
    </div>
  )
}
