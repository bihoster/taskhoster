import type { DragEvent } from 'react'
import type { Task, User } from '../api.ts'
import { day, initials, isoToday } from '../format.ts'
import Icon from './Icon.tsx'

const PRIORITY = { Alta: ['keyboard_double_arrow_up', 'high'], Média: ['drag_handle', 'medium'], Baixa: ['keyboard_arrow_down', 'low'] }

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
  draggable: boolean
  onOpen: () => void
  onDragStart: (event: DragEvent<HTMLButtonElement>) => void
  onDragEnd: () => void
  onDragOver: (event: DragEvent<HTMLButtonElement>) => void
}

export default function Card({ task, owner, done, draggable, onOpen, onDragStart, onDragEnd, onDragOver }: Props) {
  const [icon, level] = PRIORITY[task.priority]
  const due = task.due ? dueState(task.due, done) : null
  return (
    <button type="button" className="card" draggable={draggable} onClick={onOpen}
      onDragStart={onDragStart} onDragEnd={onDragEnd} onDragOver={onDragOver}>
      <strong>{task.title}</strong>
      {(due || task.description || task.comments || task.files) ? (
        <span className="card-badges">
          {due && (
            <span className={`card-due ${due[0]}`} title={`${due[1]}: ${day(task.due!)}`}>
              <Icon name={due[0] === 'done' ? 'check_circle' : 'schedule'} size={14} />{day(task.due!).slice(0, 5)}
            </span>
          )}
          {task.description && <span title="Tem descrição"><Icon name="notes" size={14} /></span>}
          {!!task.comments && <span title="Comentários"><Icon name="chat_bubble" size={14} />{task.comments}</span>}
          {!!task.files && <span title="Anexos"><Icon name="attach_file" size={14} />{task.files}</span>}
        </span>
      ) : null}
      <span className="card-foot">
        <span className={`card-priority ${level}`} title={`Prioridade ${task.priority.toLowerCase()}`}>
          <Icon name={icon} size={18} />
        </span>
        <small>TH-{task.id}</small>
        {owner && <span className="avatar" title={owner.name}>{initials(owner.name)}</span>}
      </span>
    </button>
  )
}
