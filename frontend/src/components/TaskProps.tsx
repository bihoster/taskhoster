import type { ReactNode } from 'react'
import type { Column, Lane, Task, TaskChange, User } from '../api.ts'
import { day, fullDate } from '../format.ts'
import AssigneePicker from './AssigneePicker.tsx'
import Calendar from './Calendar.tsx'
import { dueState } from './Card.tsx'
import Chip from './Chip.tsx'
import ChipMenu from './ChipMenu.tsx'
import Icon from './Icon.tsx'
import RequesterPicker from './RequesterPicker.tsx'
import UserAvatar from './UserAvatar.tsx'

type Props = {
  task: Task
  columns: Column[]
  lanes: Lane[]
  members: User[]
  onChange: (change: TaskChange) => void
  canEdit: boolean
  onAddLabel: () => void
}

const KINDS = [['Tarefa', 'task_alt', 'task'], ['Bug', 'bug_report', 'bug'], ['História', 'auto_stories', 'story']] as const
const PRIORITIES = [['Alta', 'keyboard_double_arrow_up', 'high'], ['Média', 'drag_handle', 'medium'], ['Baixa', 'keyboard_arrow_down', 'low']] as const

/** So o que esta preenchido aparece; o resto vira botao para adicionar. */
export default function TaskProps({ task, columns, lanes, members, onChange, canEdit, onAddLabel }: Props) {
  const owner = members.find((m) => m.id === task.assignee_id)
  const done = !!task.done || (columns.length > 1 && columns[columns.length - 1].id === task.column_id)
  const [state, stateName] = task.due ? dueState(task.due, done) : ['', 'Prazo']

  const hasOwner = task.assignee_id !== null
  const hasLane = task.lane_id !== null

  const assignee = (
    <Chip label="Responsável" value={owner?.name ?? (hasOwner ? 'Fora da área' : 'Vazio')} text={hasOwner ? undefined : 'Responsável'} empty={!hasOwner}
      icon={owner ? <UserAvatar name={owner.name} /> : <Icon name={hasOwner ? 'person' : 'add'} size={16} />}>
      {(close) => <AssigneePicker members={members} value={task.assignee_id}
        onPick={(assignee_id) => { close(); if (assignee_id !== task.assignee_id) onChange({ assignee_id }) }} />}
    </Chip>
  )
  const due = (
    <Chip label="Prazo" value={task.due ? `${day(task.due)}${state ? ` · ${stateName}` : ''}` : 'Vazio'} text={task.due ? undefined : 'Prazo'}
      empty={!task.due} tone={state} icon={<Icon name={task.due ? 'event' : 'add'} size={16} />}>
      {(close) => <Calendar value={task.due} onPick={(date) => { close(); if (date !== task.due) onChange({ due: date }) }} />}
    </Chip>
  )
  const lane = (
    <ChipMenu label="Raia" value={task.lane_id} onChange={(lane_id) => onChange({ lane_id })} empty={!hasLane} text={hasLane ? undefined : 'Raia'}
      icon={hasLane ? undefined : <Icon name="add" size={16} />}
      options={[{ value: null as number | null, label: 'Sem raia' }, ...lanes.map((l) => ({ value: l.id as number | null, label: l.name }))]} />
  )
  const requester = (
    <Chip label="Solicitante" value={task.requester ?? 'Vazio'} text={task.requester ? undefined : 'Solicitante'} empty={!task.requester}
      icon={task.requester ? <UserAvatar name={task.requester} /> : <Icon name="add" size={16} />}>
      {(close) => <RequesterPicker members={members} value={task.requester ?? null}
        onPick={(name) => { close(); if (name !== (task.requester ?? null)) onChange({ requester: name }) }} />}
    </Chip>
  )

  const row = (name: string, control: ReactNode) => (
    <div className="prop"><span>{name}</span>{control}</div>
  )
  return (
    <>
      <div className="props">
        {row('Situação', <ChipMenu label="Situação" tone="status" value={task.column_id} onChange={(column_id) => onChange({ column_id })}
          options={columns.map((c) => ({ value: c.id, label: c.name }))} />)}
        {row('Prioridade', <ChipMenu label="Prioridade" value={task.priority} onChange={(priority) => onChange({ priority })}
          options={PRIORITIES.map(([value, icon, level]) => ({ value, label: value, icon: <span className={`card-priority ${level}`}><Icon name={icon} size={16} /></span> }))} />)}
        {row('Tipo', <ChipMenu label="Tipo" value={task.kind ?? 'Tarefa'} onChange={(kind) => onChange({ kind })}
          options={KINDS.map(([value, icon, tone]) => ({ value, label: value, icon: <span className={`card-kind ${tone}`}><Icon name={icon} size={16} /></span> }))} />)}
        {hasOwner && row('Responsável', assignee)}
        {task.due && row('Prazo', due)}
        {hasLane && lanes.length > 0 && row('Raia', lane)}
        {task.requester && row('Solicitante', requester)}
        {task.created_at && row('Criada em', <span className="prop-fixed">{fullDate(task.created_at)}</span>)}
      </div>
      {canEdit && (
        <div className="prop-add">
          {!hasOwner && assignee}
          {!task.requester && requester}
          {!task.due && due}
          <button type="button" className="chip empty" onClick={onAddLabel}><Icon name="add" size={16} /><span>Etiqueta</span></button>
          {!hasLane && lanes.length > 0 && lane}
        </div>
      )}
    </>
  )
}
