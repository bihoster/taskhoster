import type { DragEvent } from 'react'
import type { Label, Task, User } from '../api.ts'
import { day, initials, isoToday } from '../format.ts'
import Icon from './Icon.tsx'

export const PRIORITY = { Alta: ['keyboard_double_arrow_up', 'high'], Média: ['drag_handle', 'medium'], Baixa: ['keyboard_arrow_down', 'low'] }

export const KIND = { Bug: ['bug_report', 'bug'], História: ['auto_stories', 'story'] }

/** Situacao do prazo. Quem esta na ultima coluna ja terminou e nao atrasa. */
export function dueState(due: string, done: boolean): [string, string] {
  if (done) return ['done', 'Concluída']
  if (due < isoToday()) return ['late', 'Atrasada']
  if (due === isoToday()) return ['soon', 'Vence hoje']
  if (due === isoToday(1)) return ['soon', 'Vence amanhã']
  return ['', 'Prazo']
}

type Props = {
  task: Task
  owner?: User
  done: boolean
  labels: Label[]
  subtasks?: [number, number]
  blocked?: boolean
  /** Nome da tarefa principal, so nas subtarefas */
  parent?: string
  draggable: boolean
  onOpen: () => void
  onDragStart: (event: DragEvent<HTMLButtonElement>) => void
  onDragEnd: () => void
  onDragOver: (event: DragEvent<HTMLButtonElement>) => void
}

export default function Card({ task, owner, done, labels, subtasks, blocked, parent, draggable, onOpen, onDragStart, onDragEnd, onDragOver }: Props) {
  const [icon, level] = PRIORITY[task.priority]
  const due = task.due ? dueState(task.due, done) : null
  const tags = labels.filter((l) => task.label_ids?.includes(l.id))
  const kind = task.kind && task.kind !== 'Tarefa' ? KIND[task.kind] : null
  const chips = tags.map((l) => <span key={l.id} className="label" title={l.name} style={{ background: l.color }}>{l.name}</span>)
  return (
    <button type="button" className="card" data-task={task.id} draggable={draggable} onClick={onOpen}
      onDragStart={onDragStart} onDragEnd={onDragEnd} onDragOver={onDragOver}>
      {/* Na subtarefa a faixa sobe e leva o nome da principal, sem mudar a altura do cartao */}
      {parent && (
        <span className="card-labels">
          <span className="card-parent" title={`Subtarefa de TH-${task.parent_id} ${parent}`}><Icon name="subdirectory_arrow_right" size={14} /><span>{parent}</span></span>
          {chips}
        </span>
      )}
      <strong title={task.title}>{task.title}</strong>
      {!parent && <span className="card-labels">{chips}</span>}
      <span className="card-badges">
        {blocked && <span className="card-due late" title="Esperando outra tarefa"><Icon name="block" size={14} />Bloqueada</span>}
        {!!subtasks?.[1] && <span title="Subtarefas"><Icon name="account_tree" size={14} />{subtasks[0]}/{subtasks[1]}</span>}
        {due && (
          <span className={`card-due ${due[0]}`} title={`${due[1]}: ${day(task.due!)}`}>
            <Icon name={due[0] === 'done' ? 'check_circle' : 'schedule'} size={14} />{day(task.due!).slice(0, 5)}
          </span>
        )}
        {task.done && !due && <span className="card-due done" title="Concluída"><Icon name="check_circle" size={14} />Concluída</span>}
        {!!task.check_total && (
          <span className={task.check_done === task.check_total ? 'card-due done' : undefined} title="Checklist">
            <Icon name="checklist" size={14} />{task.check_done}/{task.check_total}
          </span>
        )}
        {task.description && <span title="Tem descrição"><Icon name="notes" size={14} /></span>}
        {!!task.comments && <span title="Comentários"><Icon name="chat_bubble" size={14} />{task.comments}</span>}
        {!!task.files && <span title="Anexos"><Icon name="attach_file" size={14} />{task.files}</span>}
      </span>
      <span className="card-foot">
        <span className={`card-priority ${level}`} title={`Prioridade ${task.priority.toLowerCase()}`}>
          <Icon name={icon} size={18} />
        </span>
        {!!task.points && <span className="card-points" title="Pontos">{task.points}</span>}
        {kind && <span className={`card-kind ${kind[1]}`} title={task.kind}><Icon name={kind[0]} size={16} /></span>}
        <small>TH-{task.id}</small>
        {task.recurrence && <span className="card-repeat" title="Repete: ao concluir, a próxima é criada"><Icon name="repeat" size={16} /></span>}
        {owner && <span className="avatar" title={owner.name}>{initials(owner.name)}</span>}
      </span>
    </button>
  )
}
