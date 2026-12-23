import type { Column, Entry, Priority, Task, TaskChange, User } from '../api.ts'
import { moment } from '../format.ts'

type Props = {
  task: Task
  columns: Column[]
  members: User[]
  history: Entry[]
  onClose: () => void
  onChange: (change: TaskChange) => void
}

export default function TaskPanel({ task, columns, members, history, onClose, onChange }: Props) {
  const gone = task.assignee_id !== null && !members.some((m) => m.id === task.assignee_id)
  return (
    <aside className="panel" aria-label={`Tarefa TH-${task.id}`}>
      <header>
        <small>TH-{task.id}</small>
        <button className="ghost" onClick={onClose}>Fechar</button>
      </header>
      <input className="title" aria-label="Título" key={`t${task.id}${task.title}`} defaultValue={task.title} maxLength={200}
        onBlur={(e) => {
          const title = e.target.value.trim()
          if (title && title !== task.title) onChange({ title })
          else e.target.value = task.title
        }} />
      <textarea aria-label="Descrição" rows={5} maxLength={10000} placeholder="Descrição"
        key={`d${task.id}${task.description}`} defaultValue={task.description}
        onBlur={(e) => e.target.value !== task.description && onChange({ description: e.target.value })} />
      <dl>
        <dt>Situação</dt>
        <dd>
          <select aria-label="Situação" value={task.column_id} onChange={(e) => onChange({ column_id: Number(e.target.value) })}>
            {columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </dd>
        <dt>Responsável</dt>
        <dd>
          <select aria-label="Responsável" value={task.assignee_id ?? ''}
            onChange={(e) => onChange({ assignee_id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Ninguém</option>
            {gone && <option value={task.assignee_id!}>Fora da área</option>}
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </dd>
        <dt>Prazo</dt>
        <dd>
          <input type="date" aria-label="Prazo" key={`p${task.id}${task.due}`} defaultValue={task.due ?? ''}
            onBlur={(e) => e.target.value !== (task.due ?? '') && onChange({ due: e.target.value || null })} />
        </dd>
        <dt>Prioridade</dt>
        <dd>
          <select aria-label="Prioridade" value={task.priority} onChange={(e) => onChange({ priority: e.target.value as Priority })}>
            {['Alta', 'Média', 'Baixa'].map((p) => <option key={p}>{p}</option>)}
          </select>
        </dd>
      </dl>
      <h3>Histórico</h3>
      <ul className="history">
        {history.map((h, i) => (
          <li key={i}>
            <strong>{h.who}</strong> {h.what}
            <small>{moment(h.at)}</small>
          </li>
        ))}
      </ul>
    </aside>
  )
}
