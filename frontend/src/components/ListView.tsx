import { useState } from 'react'
import type { Column, Label, Task, TaskChange, User } from '../api.ts'
import { day, plain } from '../format.ts'
import AssigneePicker from './AssigneePicker.tsx'
import Calendar from './Calendar.tsx'
import { dueState, KIND, PRIORITY } from './Card.tsx'
import Chip from './Chip.tsx'
import Icon from './Icon.tsx'
import UserAvatar from './UserAvatar.tsx'

type Props = { tasks: Task[]; columns: Column[]; members: User[]; onOpen: (id: number) => void; all?: Task[]; labels?: Label[]
  // So quem pode editar recebe: aparecem as caixas de marcar
  onBulk?: (ids: number[], change: TaskChange) => Promise<void> }

const ORDER = { Alta: 0, Média: 1, Baixa: 2 }
const HEADS = ['Número', 'Título', 'Situação', 'Responsável', 'Prazo', 'Prioridade'] as const

/** As mesmas tarefas do quadro em linhas, ordenaveis por qualquer coluna. */
export default function ListView({ tasks, columns, members, onOpen, all = tasks, labels = [], onBulk }: Props) {
  const [marked, setMarked] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [sort, setSort] = useState<{ by: (typeof HEADS)[number]; up: boolean }>({ by: 'Número', up: true })
  const owner = (t: Task) => members.find((m) => m.id === t.assignee_id)?.name ?? ''
  const position = (t: Task) => columns.findIndex((c) => c.id === t.column_id)

  const value = (t: Task): string | number => {
    if (sort.by === 'Título') return plain(t.title)
    if (sort.by === 'Situação') return position(t)
    // Sem responsavel e sem prazo vao para o fim
    if (sort.by === 'Responsável') return plain(owner(t)) || '~'
    if (sort.by === 'Prazo') return t.due ?? '~'
    if (sort.by === 'Prioridade') return ORDER[t.priority]
    return t.id
  }
  const rows = [...tasks].sort((a, b) => {
    const [x, y] = [value(a), value(b)]
    return (x < y ? -1 : x > y ? 1 : 0) * (sort.up ? 1 : -1)
  })

  // O que o filtro escondeu nao e alterado junto
  const chosen = rows.filter((t) => marked.includes(t.id)).map((t) => t.id)
  const mark = (id: number) => setMarked((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]))

  async function apply(change: TaskChange) {
    setBusy(true)
    await onBulk!(chosen, change)
    setBusy(false)
  }

  return (
    <div className="view-panel">
      {onBulk && chosen.length > 0 && (
        <fieldset className="bulk-bar" disabled={busy} aria-label="Alterar as marcadas">
          <strong role="status">{chosen.length === 1 ? '1 marcada' : `${chosen.length} marcadas`}</strong>
          <Chip label="Mudar situação" value="Situação">
            {(close) => (
              <div role="listbox" aria-label="Situação">
                {columns.map((c) => (
                  <button key={c.id} type="button" role="option" aria-selected={false} className="chip-option"
                    onClick={() => { close(); void apply({ column_id: c.id }) }}><span>{c.name}</span></button>
                ))}
              </div>
            )}
          </Chip>
          <Chip label="Mudar responsável" value="Responsável">
            {(close) => <AssigneePicker members={members} value={null} onPick={(assignee_id) => { close(); void apply({ assignee_id }) }} />}
          </Chip>
          <Chip label="Mudar prazo" value="Prazo">
            {(close) => <Calendar value={null} onPick={(due) => { close(); void apply({ due }) }} />}
          </Chip>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMarked([])}>Desmarcar</button>
        </fieldset>
      )}
      <table className="list-view">
        <thead>
          <tr>
            {onBulk && (
              <th className="list-mark">
                <input type="checkbox" aria-label="Marcar todas" checked={rows.length > 0 && chosen.length === rows.length}
                  onChange={() => setMarked(chosen.length === rows.length ? [] : rows.map((t) => t.id))} />
              </th>
            )}
            {HEADS.map((head) => (
              <th key={head} aria-sort={sort.by === head ? (sort.up ? 'ascending' : 'descending') : undefined}>
                <button type="button" onClick={() => setSort({ by: head, up: sort.by === head ? !sort.up : true })}>
                  {head}{sort.by === head && <Icon name={sort.up ? 'arrow_upward' : 'arrow_downward'} size={14} />}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => {
            const done = !!t.done || position(t) === columns.length - 1
            // A cor mostra em que ponto do caminho a tarefa esta
            const stage = done ? 'done' : position(t) === 0 ? 'todo' : 'doing'
            const name = owner(t)
            const [priorityIcon, level] = PRIORITY[t.priority]
            const kind = t.kind && t.kind !== 'Tarefa' ? KIND[t.kind] : null
            const due = t.due ? dueState(t.due, done) : null
            const tags = labels.filter((l) => t.label_ids?.includes(l.id))
            return (
              <tr key={t.id} onClick={() => onOpen(t.id)} className={chosen.includes(t.id) ? 'marked' : undefined}>
                {onBulk && (
                  <td className="list-mark" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" aria-label={`Marcar TH-${t.id}`} checked={marked.includes(t.id)} onChange={() => mark(t.id)} />
                  </td>
                )}
                <td className="list-number">TH-{t.id}</td>
                <td className="list-title">
                  <span className="list-name">
                    {kind && <span className={`card-kind ${kind[1]}`} title={t.kind}><Icon name={kind[0]} size={16} /></span>}
                    <button type="button" className={done ? 'link-button finished' : 'link-button'}>{t.title}</button>
                    {tags.map((l) => <span key={l.id} className="label" style={{ background: l.color }}>{l.name}</span>)}
                  </span>
                  {t.parent_id && <small className="list-parent"><Icon name="subdirectory_arrow_right" size={13} />{all.find((p) => p.id === t.parent_id)?.title}</small>}
                </td>
                <td><span className={`list-status ${stage}`}>{columns[position(t)]?.name}</span></td>
                <td className="list-owner">
                  {name ? <span className="list-person"><UserAvatar name={name} />{name}</span>
                    : <span className="list-person none"><span className="list-nobody"><Icon name="person" size={15} /></span>Sem responsável</span>}
                </td>
                <td className="list-due">
                  {due ? (
                    <span className={`card-due ${due[0]}`} title={due[1]}>
                      <Icon name={due[0] === 'done' ? 'check_circle' : 'schedule'} size={14} />{day(t.due!)}
                    </span>
                  ) : <span className="list-empty">-</span>}
                </td>
                <td className="list-priority"><span className={`card-priority ${level}`}><Icon name={priorityIcon} size={18} /></span>{t.priority}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {rows.length === 0 && <p className="muted view-empty">Nenhuma tarefa para mostrar.</p>}
    </div>
  )
}
