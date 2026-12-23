import type { Column, Lane, Task, TaskChange, User } from '../api.ts'
import { day } from '../format.ts'
import AssigneePicker from './AssigneePicker.tsx'
import { dueState } from './Card.tsx'
import Chip from './Chip.tsx'
import ChipMenu from './ChipMenu.tsx'
import Icon from './Icon.tsx'
import Swatches from './Swatches.tsx'
import UserAvatar from './UserAvatar.tsx'

type Props = { task: Task; columns: Column[]; lanes: Lane[]; members: User[]; onChange: (change: TaskChange) => void }

const KINDS = [['Tarefa', 'task_alt', 'task'], ['Bug', 'bug_report', 'bug'], ['História', 'auto_stories', 'story']] as const
const PRIORITIES = [['Alta', 'keyboard_double_arrow_up', 'high'], ['Média', 'drag_handle', 'medium'], ['Baixa', 'keyboard_arrow_down', 'low']] as const

/** Linha de propriedades logo abaixo do titulo. */
export default function TaskProps({ task, columns, lanes, members, onChange }: Props) {
  const owner = members.find((m) => m.id === task.assignee_id)
  const done = !!task.done || (columns.length > 1 && columns[columns.length - 1].id === task.column_id)
  const [state, stateName] = task.due ? dueState(task.due, done) : ['', 'Prazo']
  return (
    <div className="chips">
      <button type="button" className={task.done ? 'chip done' : 'chip'} aria-pressed={!!task.done} onClick={() => onChange({ done: !task.done })}>
        <Icon name={task.done ? 'check_circle' : 'radio_button_unchecked'} size={16} /><span>{task.done ? 'Concluída' : 'Concluir'}</span>
      </button>
      <ChipMenu label="Situação" tone="status" value={task.column_id} onChange={(column_id) => onChange({ column_id })}
        options={columns.map((c) => ({ value: c.id, label: c.name }))} />
      <Chip label="Responsável" value={owner?.name ?? (task.assignee_id === null ? 'Responsável' : 'Fora da área')} empty={task.assignee_id === null}
        icon={owner ? <UserAvatar name={owner.name} /> : <Icon name="person" size={16} />}>
        {(close) => <AssigneePicker members={members} value={task.assignee_id}
          onPick={(assignee_id) => { close(); if (assignee_id !== task.assignee_id) onChange({ assignee_id }) }} />}
      </Chip>
      <Chip label="Prazo" value={task.due ? `${day(task.due)}${state ? ` · ${stateName}` : ''}` : 'Prazo'} empty={!task.due} tone={state}
        icon={<Icon name="event" size={16} />}>
        {(close) => (
          <div className="chip-form">
            <input className="input" type="date" aria-label="Data do prazo" autoFocus defaultValue={task.due ?? ''}
              onBlur={(e) => e.target.value !== (task.due ?? '') && onChange({ due: e.target.value || null })}
              onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.blur(), close())} />
            {task.due && <button type="button" className="chip-option" onClick={() => { close(); onChange({ due: null }) }}>
              <Icon name="event_busy" size={16} /><span>Tirar prazo</span>
            </button>}
          </div>
        )}
      </Chip>
      <ChipMenu label="Prioridade" value={task.priority} onChange={(priority) => onChange({ priority })}
        options={PRIORITIES.map(([value, icon, level]) => ({ value, label: value, icon: <span className={`card-priority ${level}`}><Icon name={icon} size={16} /></span> }))} />
      <ChipMenu label="Tipo" value={task.kind ?? 'Tarefa'} onChange={(kind) => onChange({ kind })}
        options={KINDS.map(([value, icon, tone]) => ({ value, label: value, icon: <span className={`card-kind ${tone}`}><Icon name={icon} size={16} /></span> }))} />
      {lanes.length > 0 && (
        <ChipMenu label="Raia" value={task.lane_id} onChange={(lane_id) => onChange({ lane_id })} empty={task.lane_id === null}
          options={[{ value: null as number | null, label: 'Sem raia' }, ...lanes.map((l) => ({ value: l.id as number | null, label: l.name }))]} />
      )}
      <Chip label="Capa" value="Capa" empty={!task.cover}
        icon={task.cover ? <span className="chip-dot" style={{ background: task.cover }} /> : <Icon name="palette" size={16} />}>
        {(close) => <div className="chip-form"><Swatches label="Cor da capa" value={task.cover} allowNone onChange={(cover) => { close(); onChange({ cover }) }} /></div>}
      </Chip>
    </div>
  )
}
