import { useEffect, type ReactNode } from 'react'
import type { Label, Task, User } from '../api.ts'
import { isoToday, plain } from '../format.ts'
import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import Icon from './Icon.tsx'
import UserAvatar from './UserAvatar.tsx'

// Dentro de um grupo as opcoes somam; entre grupos, a tarefa precisa passar em todos. Responsavel 0 e "sem responsavel"
export type Filter = { text: string; assignee: number[]; status: string[]; due: string[]; priority: string[]; label: number[] }

export const NO_FILTER: Filter = { text: '', assignee: [], status: [], due: [], priority: [], label: [] }

const DUE = [['none', 'Sem prazo'], ['late', 'Atrasadas'], ['today', 'Vencem hoje'], ['week', 'Vencem em 7 dias'], ['month', 'Vencem em 30 dias']] as const

/** Quais tarefas aparecem no quadro. `lastColumn` e a coluna em que a tarefa ja terminou. */
export function filterTasks(tasks: Task[], filter: Filter, lastColumn?: number) {
  const term = plain(filter.text.trim())
  return tasks.filter((t) => {
    const done = !!t.done || t.column_id === lastColumn
    const due = (key: string) => {
      if (key === 'none') return !t.due
      if (!t.due) return false
      if (key === 'late') return t.due < isoToday() && !done
      if (key === 'today') return t.due === isoToday()
      return t.due >= isoToday() && t.due <= isoToday(key === 'week' ? 7 : 30)
    }
    if (term && !plain(t.title).includes(term) && !`th-${t.id}`.includes(term)) return false
    if (filter.assignee.length && !(t.assignee_ids.length ? t.assignee_ids : [0]).some((id) => filter.assignee.includes(id))) return false
    if (filter.status.length && !filter.status.includes(done ? 'done' : 'open')) return false
    if (filter.priority.length && !filter.priority.includes(t.priority)) return false
    if (filter.label.length && !filter.label.some((id) => t.label_ids?.includes(id))) return false
    return !filter.due.length || filter.due.some(due)
  })
}

type Props = { filter: Filter; onChange: (filter: Filter) => void; userId: number; members: User[]; labels: Label[] }

/** Botao Filtrar que abre um painel na lateral direita, com caixas de marcar. */
export default function Filters({ filter, onChange, userId, members, labels }: Props) {
  const { open, setOpen, containerRef, triggerRef } = useDropdownMenu()
  const count = [filter.assignee, filter.status, filter.due, filter.priority, filter.label].reduce((n, list) => n + list.length, filter.text ? 1 : 0)

  // O painel cobre parte do quadro; num link ou troca de tela ele nao pode ficar para tras
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    window.addEventListener('popstate', close)
    return () => window.removeEventListener('popstate', close)
  }, [open, setOpen])

  function check<K extends 'assignee' | 'status' | 'due' | 'priority' | 'label'>(key: K, value: Filter[K][number], content: ReactNode) {
    const list = filter[key] as (string | number)[]
    return (
      <label key={value} className="filter-check">
        <input type="checkbox" checked={list.includes(value)}
          onChange={(e) => onChange({ ...filter, [key]: e.target.checked ? [...list, value] : list.filter((v) => v !== value) })} />
        <span>{content}</span>
      </label>
    )
  }
  const others = members.filter((m) => m.id !== userId)

  return (
    <div ref={containerRef} className="filters" role="search" aria-label="Filtros do projeto">
      <button ref={triggerRef} type="button" className="btn btn-secondary btn-sm" aria-haspopup="true" aria-expanded={open} title="Filtrar" onClick={() => setOpen((v) => !v)}>
        <Icon name="filter_list" size={16} /><span className="wide-text">Filtrar</span>{count > 0 && ` (${count})`}
      </button>
      {count > 0 && (
        <button type="button" className="add" onClick={() => onChange(NO_FILTER)}><Icon name="close" size={16} />Limpar<span className="wide-text"> filtros</span></button>
      )}
      {open && (
        <div className="filter-drawer" role="group" aria-label="Filtro">
          <header>
            <strong>Filtro</strong>
            <button type="button" className="add" aria-label="Fechar o filtro" title="Fechar" onClick={() => setOpen(false)}><Icon name="close" /></button>
          </header>
          <label className="filter-field">
            <span>Palavra-chave</span>
            <input className="input" type="search" autoFocus aria-label="Filtrar por título ou número" placeholder="Título ou TH-12"
              value={filter.text} onChange={(e) => onChange({ ...filter, text: e.target.value })} />
          </label>
          <fieldset>
            <legend>Responsáveis</legend>
            {check('assignee', 0, 'Sem responsável')}
            {check('assignee', userId, 'Atribuídas a mim')}
            {others.length > 0 && (
              <details open={others.some((m) => filter.assignee.includes(m.id))}>
                <summary>Outras pessoas</summary>
                {others.map((m) => check('assignee', m.id, <><UserAvatar name={m.name} />{m.name}</>))}
              </details>
            )}
          </fieldset>
          <fieldset>
            <legend>Situação</legend>
            {check('status', 'done', 'Concluídas')}
            {check('status', 'open', 'Não concluídas')}
          </fieldset>
          <fieldset>
            <legend>Prazo</legend>
            {DUE.map(([value, text]) => check('due', value, text))}
          </fieldset>
          <fieldset>
            <legend>Prioridade</legend>
            {['Alta', 'Média', 'Baixa'].map((v) => check('priority', v, v))}
          </fieldset>
          {labels.length > 0 && (
            <fieldset>
              <legend>Etiquetas</legend>
              {labels.map((l) => check('label', l.id, <span className="filter-label" style={{ background: l.color }}>{l.name}</span>))}
            </fieldset>
          )}
        </div>
      )}
    </div>
  )
}
