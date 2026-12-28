import { useState } from 'react'
import { POINTS, type Column, type Label, type Sprint, type Task, type TaskChange, type User } from '../api.ts'
import { day, plain } from '../format.ts'
import AssigneePicker from './AssigneePicker.tsx'
import Calendar from './Calendar.tsx'
import { dueState, KIND, PRIORITY } from './Card.tsx'
import Chip from './Chip.tsx'
import ChipMenu from './ChipMenu.tsx'
import Icon from './Icon.tsx'
import UserAvatar from './UserAvatar.tsx'

type Props = { tasks: Task[]; columns: Column[]; members: User[]; onOpen: (id: number) => void; all?: Task[]; labels?: Label[]; sprints?: Sprint[]
  // So quem pode editar recebe: aparecem as caixas de marcar
  onBulk?: (ids: number[], change: TaskChange) => Promise<void>
  // Com isto, as celulas viram campos de escolha
  onChange?: (id: number, change: TaskChange) => void }

const ORDER = { Alta: 0, Média: 1, Baixa: 2 }
const HEADS = ['Número', 'Título', 'Situação', 'Responsável', 'Prazo', 'Prioridade', 'Pontos'] as const

const avatar = (name: string) => (name ? <UserAvatar name={name} /> : <span className="list-nobody"><Icon name="person" size={15} /></span>)
const dueIcon = (due: [string, string] | null) => <Icon name={due?.[0] === 'done' ? 'check_circle' : 'schedule'} size={14} />
const priorityMark = (priority: Task['priority']) => (
  <span className={`card-priority ${PRIORITY[priority][1]}`}><Icon name={PRIORITY[priority][0]} size={18} /></span>
)

/** As mesmas tarefas do quadro em linhas, ordenaveis por qualquer coluna. */
export default function ListView({ tasks, columns, members, onOpen, all = tasks, labels = [], sprints = [], onBulk, onChange }: Props) {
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
    if (sort.by === 'Pontos') return t.points ?? 99
    return t.id
  }
  const rows = [...tasks].sort((a, b) => {
    const [x, y] = [value(a), value(b)]
    return (x < y ? -1 : x > y ? 1 : 0) * (sort.up ? 1 : -1)
  })

  // O que o filtro escondeu nao e alterado junto
  // Pontos so aparecem em projeto que trabalha com sprint
  const heads = sprints.length ? HEADS : HEADS.filter((h) => h !== 'Pontos')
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
          {sprints.length > 0 && (
            <Chip label="Mudar sprint" value="Sprint">
              {(close) => (
                <div role="listbox" aria-label="Sprint">
                  {[{ id: null, name: 'Fora de sprint' }, ...sprints.filter((s) => !s.closed_at)].map((s) => (
                    <button key={s.id ?? 0} type="button" role="option" aria-selected={false} className="chip-option"
                      onClick={() => { close(); void apply({ sprint_id: s.id }) }}><span>{s.name}</span></button>
                  ))}
                </div>
              )}
            </Chip>
          )}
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
            {heads.map((head) => (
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
            const kind = t.kind && t.kind !== 'Tarefa' ? KIND[t.kind] : null
            const due = t.due ? dueState(t.due, done) : null
            const tags = labels.filter((l) => t.label_ids?.includes(l.id))
            return (
              <tr key={t.id} data-task={t.id} onClick={() => onOpen(t.id)} className={chosen.includes(t.id) ? 'marked' : undefined}>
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
                {onChange ? (
                  <>
                    <td className="list-edit" onClick={(e) => e.stopPropagation()}>
                      <ChipMenu label="Situação" value={t.column_id} tone={`list-status ${stage}`} icon={<span />}
                        options={columns.map((c) => ({ value: c.id, label: c.name }))} onChange={(column_id) => onChange(t.id, { column_id })} />
                    </td>
                    <td className="list-owner list-edit" onClick={(e) => e.stopPropagation()}>
                      <Chip label="Responsável" value={name || 'Sem responsável'} empty={!name} tone="list-cell" icon={avatar(name)}>
                        {(close) => <AssigneePicker members={members} value={t.assignee_id} onPick={(assignee_id) => { close(); if (assignee_id !== t.assignee_id) onChange(t.id, { assignee_id }) }} />}
                      </Chip>
                    </td>
                    <td className="list-due list-edit" onClick={(e) => e.stopPropagation()}>
                      <Chip label="Prazo" value={t.due ? day(t.due) : 'Sem prazo'} empty={!due} tone={`list-date ${due?.[0] ?? ''}`} icon={dueIcon(due)}>
                        {(close) => <Calendar value={t.due} onPick={(next) => { close(); if (next !== t.due) onChange(t.id, { due: next }) }} />}
                      </Chip>
                    </td>
                    <td className="list-priority list-edit" onClick={(e) => e.stopPropagation()}>
                      <ChipMenu label="Prioridade" value={t.priority} tone="list-cell" icon={priorityMark(t.priority)}
                        options={(['Alta', 'Média', 'Baixa'] as const).map((v) => ({ value: v, label: v, icon: priorityMark(v) }))}
                        onChange={(priority) => onChange(t.id, { priority })} />
                    </td>
                  </>
                ) : (
                  <>
                    <td><span className={`list-status ${stage}`}>{columns[position(t)]?.name}</span></td>
                    <td className="list-owner"><span className={name ? 'list-person' : 'list-person none'}>{avatar(name)}{name || 'Sem responsável'}</span></td>
                    <td className="list-due">
                      {due ? <span className={`card-due ${due[0]}`} title={due[1]}>{dueIcon(due)}{day(t.due!)}</span> : <span className="list-empty">-</span>}
                    </td>
                    <td className="list-priority">{priorityMark(t.priority)}{t.priority}</td>
                  </>
                )}
                {sprints.length > 0 && (
                  <td className="list-points list-edit" onClick={(e) => e.stopPropagation()}>
                    {onChange ? (
                      <ChipMenu label="Pontos" value={t.points ?? null} tone="list-cell" icon={<span />} empty={!t.points} text={String(t.points ?? '-')}
                        options={[{ value: null as number | null, label: 'Sem pontos' }, ...POINTS.map((n) => ({ value: n as number | null, label: String(n) }))]}
                        onChange={(points) => onChange(t.id, { points })} />
                    ) : t.points ?? '-'}
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
      {rows.length === 0 && <p className="muted view-empty">Nenhuma tarefa para mostrar.</p>}
    </div>
  )
}
