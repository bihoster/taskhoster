import type { DragEvent } from 'react'
import type { Label, Task, User } from '../api.ts'
import { day, duration, isoToday, shortDay } from '../format.ts'
import Icon from './Icon.tsx'
import Avatars from './Avatars.tsx'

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
  owners?: User[]
  done: boolean
  labels: Label[]
  subtasks?: [number, number]
  blocked?: boolean
  /** Nome da tarefa principal, so nas subtarefas */
  parent?: string
  draggable: boolean
  marked?: boolean
  onOpen: () => void
  /** Abre ou fecha os itens do checklist no proprio cartao */
  onItems?: () => void
  itemsOpen?: boolean
  onDragStart: (event: DragEvent<HTMLButtonElement>) => void
  onDragEnd: () => void
  onDragOver: (event: DragEvent<HTMLButtonElement>) => void
}

export default function Card({ task, owners = [], done, labels, subtasks, blocked, parent, draggable, onOpen, onDragStart, onDragEnd, onDragOver, marked, onItems, itemsOpen }: Props) {
  const [icon, level] = PRIORITY[task.priority]
  const due = task.due ? dueState(task.due, done) : null
  const tags = labels.filter((l) => task.label_ids?.includes(l.id))
  const kind = task.kind && task.kind !== 'Tarefa' ? KIND[task.kind] : null
  // Sem permissao de mover nao ha botao de concluir, entao o selo verde vem no proprio titulo
  const sealed = done && !draggable
  return (
    <button type="button" className={done ? 'card done' : 'card'} data-task={task.id} title={`TH-${task.id}`} aria-pressed={marked} draggable={draggable}
      onClick={(e) => (onItems && (e.target as Element).closest('[data-items]') ? onItems() : onOpen())}
      onDragStart={onDragStart} onDragEnd={onDragEnd} onDragOver={onDragOver}>
      {parent && (
        <span className="card-parent" title={`Subtarefa de TH-${task.parent_id} ${parent}`}><Icon name="subdirectory_arrow_right" size={14} /><span>{parent}</span></span>
      )}
      {tags.length > 0 && (
        <span className="card-labels">
          {tags.map((l) => <span key={l.id} className="card-bar" title={l.name} style={{ background: l.color }}><span className="visually-hidden">{l.name}</span></span>)}
        </span>
      )}
      <strong>{sealed && <Icon name="check_circle" size={16} />}{task.title}</strong>
      <span className="card-badges">
        {!done && task.assignee_ids.length > 0 && task.assignee_ids.every((id) => task.paused_ids?.includes(id)) && (
          <span className="card-due soon"><Icon name="pause_circle" size={14} />Pausado</span>
        )}
        {blocked && <span className="card-due late" title="Esperando outra tarefa"><Icon name="block" size={14} />Bloqueada</span>}
        {due && (
          <span className={`card-due ${due[0]}`} title={`${due[1]}: ${day(task.due!)}`}>
            <Icon name="schedule" size={14} />{shortDay(task.due!)}
          </span>
        )}
        {task.description && <span title="Tem descrição"><Icon name="notes" size={14} /></span>}
        {!!task.check_total && (
          <span className={task.check_done === task.check_total ? 'card-due done' : onItems ? 'card-due' : undefined}
            data-items={onItems ? '' : undefined} title={onItems ? (itemsOpen ? 'Esconder os itens' : 'Mostrar os itens') : 'Checklist'}>
            <Icon name="check_box" size={14} />{task.check_done}/{task.check_total}
          </span>
        )}
        {!!subtasks?.[1] && <span title="Subtarefas"><Icon name="account_tree" size={14} />{subtasks[0]}/{subtasks[1]}</span>}
        {(task.running || !!task.seconds) && (
          <span className={task.running ? 'card-time running' : 'card-time'} title={task.running ? 'Tempo contando' : 'Tempo trabalhado'}>
            <Icon name="timer" size={14} />{duration(task.seconds ?? 0)}
          </span>
        )}
        {!!task.comments && <span title="Comentários"><Icon name="chat_bubble" size={14} />{task.comments}</span>}
        {!!task.files && <span title="Anexos"><Icon name="attach_file" size={14} />{task.files}</span>}
        {/* A prioridade media e o padrao e fica fora do cartao */}
        {task.priority !== 'Média' && <span className={`card-priority ${level}`} title={`Prioridade ${task.priority.toLowerCase()}`}><Icon name={icon} size={16} /></span>}
        {!!task.points && <span className="card-points" title="Pontos">{task.points}</span>}
        {kind && <span className={`card-kind ${kind[1]}`} title={task.kind}><Icon name={kind[0]} size={16} /></span>}
        {task.recurrence && <span className="card-repeat" title="Repete: ao concluir, a próxima é criada"><Icon name="repeat" size={16} /></span>}
        {owners.length > 0 && <Avatars names={owners.map((m) => m.name)} className="avatar" />}
      </span>
    </button>
  )
}
