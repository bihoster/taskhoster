import { COLUMNS, type Task } from '../data.ts'

type Props = { task: Task; onClose: () => void; onMove: (id: string, status: string) => void }

export default function TaskPanel({ task, onClose, onMove }: Props) {
  return (
    <aside className="panel" aria-label={`Tarefa ${task.id}`}>
      <header>
        <small>{task.id}</small>
        <button className="ghost" onClick={onClose}>Fechar</button>
      </header>
      <h2>{task.title}</h2>
      <p>{task.description}</p>
      <dl>
        <dt>Situação</dt>
        <dd>
          <select aria-label="Situação" value={task.status} onChange={(e) => onMove(task.id, e.target.value)}>
            {COLUMNS.map((c) => <option key={c}>{c}</option>)}
          </select>
        </dd>
        <dt>Responsável</dt><dd>{task.owner}</dd>
        <dt>Prazo</dt><dd>{task.due}</dd>
        <dt>Prioridade</dt><dd>{task.priority}</dd>
      </dl>
      <h3>Histórico</h3>
      <ul className="history">
        {task.history.map((h, i) => (
          <li key={i}>
            <strong>{h.who}</strong> {h.what}
            <small>{h.when}</small>
          </li>
        ))}
      </ul>
    </aside>
  )
}
