import { useState, type ReactNode } from 'react'
import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import { POINTS, type Column, type Label, type Lane, type Sprint, type Task, type TaskChange, type User } from '../api.ts'
import { day, fullDate } from '../format.ts'
import AssigneePicker from './AssigneePicker.tsx'
import Calendar from './Calendar.tsx'
import { dueState } from './Card.tsx'
import Chip from './Chip.tsx'
import ChipMenu from './ChipMenu.tsx'
import Icon from './Icon.tsx'
import RequesterPicker from './RequesterPicker.tsx'
import Avatars from './Avatars.tsx'
import UserAvatar from './UserAvatar.tsx'

type Props = {
  task: Task
  columns: Column[]
  lanes: Lane[]
  members: User[]
  onChange: (change: TaskChange) => void
  canEdit: boolean
  labels: Label[]
  labeling: boolean
  onLabeling: (open: boolean) => void
  onChecklist: () => void
  onAttach: () => void
  createdBy?: string
  sprints?: Sprint[]
}

const REPEATS = [[null, 'Não repete'], ['diaria', 'Todo dia'], ['semanal', 'Toda semana'], ['quinzenal', 'A cada 15 dias'], ['mensal', 'Todo mês']] as const
const KINDS = [['Tarefa', 'task_alt', 'task'], ['Bug', 'bug_report', 'bug'], ['História', 'auto_stories', 'story']] as const
const PRIORITIES = [['Alta', 'keyboard_double_arrow_up', 'high'], ['Média', 'drag_handle', 'medium'], ['Baixa', 'keyboard_arrow_down', 'low']] as const

/** Botoes de acao no topo e, abaixo, so o que esta preenchido. O resto entra pelo botao Adicionar. */
export default function TaskProps({ task, columns, lanes, members, onChange, canEdit, labels, labeling, onLabeling, onChecklist, onAttach, createdBy, sprints = [] }: Props) {
  const add = useDropdownMenu()
  // Campo escolhido no menu Adicionar, mostrado junto dos preenchidos ate ganhar um valor
  const [extra, setExtra] = useState<string[]>([])
  const owners = members.filter((m) => task.assignee_ids.includes(m.id))
  const done = !!task.done || (columns.length > 1 && columns[columns.length - 1].id === task.column_id)
  const [state, stateName] = task.due ? dueState(task.due, done) : ['', 'Prazo']

  const hasOwner = task.assignee_ids.length > 0
  const ownerNames = owners.map((m) => m.name).join(', ')
  const hasLane = task.lane_id !== null
  const chosen = labels.filter((l) => task.label_ids?.includes(l.id))
  // Sem permissao de editar nao faz sentido convidar a preencher
  const invite = (action: string) => (canEdit ? action : '—')
  const plus = canEdit ? <Icon name="add" size={16} /> : undefined

  const assignee = (
    <Chip label="Responsáveis" value={ownerNames || (hasOwner ? 'Fora da área' : 'Vazio')} text={hasOwner ? undefined : invite('Atribuir')} empty={!hasOwner}
      icon={owners.length ? <Avatars names={owners.map((m) => m.name)} /> : hasOwner ? <Icon name="person" size={16} /> : plus}>
      {() => <AssigneePicker members={members} value={task.assignee_ids} onChange={(assignee_ids) => onChange({ assignee_ids })} />}
    </Chip>
  )
  const due = (
    <Chip label="Prazo" value={task.due ? `${day(task.due)}${state ? ` · ${stateName}` : ''}` : 'Vazio'} text={task.due ? undefined : invite('Definir')}
      empty={!task.due} tone={state} icon={task.due ? <Icon name="event" size={16} /> : plus}>
      {(close) => <Calendar value={task.due} onPick={(date) => { close(); if (date !== task.due) onChange({ due: date }) }} />}
    </Chip>
  )
  const start = (
    <Chip label="Início" value={task.start ? day(task.start) : 'Vazio'} text={task.start ? undefined : invite('Definir')} empty={!task.start}
      icon={task.start ? <Icon name="event" size={16} /> : plus}>
      {(close) => <Calendar value={task.start ?? null} clearText="Tirar início" onPick={(date) => { close(); if (date !== (task.start ?? null)) onChange({ start: date }) }} />}
    </Chip>
  )
  const lane = (
    <ChipMenu label="Raia" value={task.lane_id} onChange={(lane_id) => onChange({ lane_id })} empty={!hasLane} text={hasLane ? undefined : invite('Definir')}
      icon={hasLane ? undefined : plus}
      options={[{ value: null as number | null, label: 'Sem raia' }, ...lanes.map((l) => ({ value: l.id as number | null, label: l.name }))]} />
  )
  const requester = (
    <Chip label="Solicitante" value={task.requester ?? 'Vazio'} text={task.requester ? undefined : invite('Informar')} empty={!task.requester}
      icon={task.requester ? <UserAvatar name={task.requester} /> : plus}>
      {(close) => <RequesterPicker members={members} value={task.requester ?? null}
        onPick={(name) => { close(); if (name !== (task.requester ?? null)) onChange({ requester: name }) }} />}
    </Chip>
  )

  const labelsButton = (
    <button type="button" className={chosen.length ? 'chip labels' : 'chip empty'} aria-expanded={labeling}
      aria-label={`Etiquetas: ${chosen.map((l) => l.name).join(', ') || 'Vazio'}`} onClick={() => onLabeling(!labeling)}>
      {chosen.length === 0 && plus}
      {chosen.length === 0 ? <span>{invite('Adicionar')}</span> : chosen.map((l) => <span key={l.id} className="label" style={{ background: l.color }}>{l.name}</span>)}
    </button>
  )
  const priority = (
    <ChipMenu label="Prioridade" value={task.priority} onChange={(value) => onChange({ priority: value })}
      options={PRIORITIES.map(([value, icon, level]) => ({ value, label: value, icon: <span className={`card-priority ${level}`}><Icon name={icon} size={16} /></span> }))} />
  )
  const kind = (
    <ChipMenu label="Tipo" value={task.kind ?? 'Tarefa'} onChange={(value) => onChange({ kind: value })}
      options={KINDS.map(([value, icon, tone]) => ({ value, label: value, icon: <span className={`card-kind ${tone}`}><Icon name={icon} size={16} /></span> }))} />
  )
  const sprint = (
    <ChipMenu label="Sprint" value={task.sprint_id ?? null} onChange={(sprint_id) => onChange({ sprint_id })}
      empty={!task.sprint_id} options={[{ value: null as number | null, label: 'Fora de sprint' }, ...sprints.filter((s) => !s.closed_at || s.id === task.sprint_id).map((s) => ({ value: s.id as number | null, label: s.name }))]} />
  )
  const points = (
    <ChipMenu label="Pontos" value={task.points ?? null} onChange={(value) => onChange({ points: value })}
      empty={!task.points} options={[{ value: null as number | null, label: 'Sem pontos' }, ...POINTS.map((n) => ({ value: n as number | null, label: String(n) }))]} />
  )
  const repeat = (
    <ChipMenu label="Repete" value={task.recurrence ?? null} onChange={(recurrence) => onChange({ recurrence })}
      icon={task.recurrence ? <Icon name="repeat" size={16} /> : undefined} empty={!task.recurrence}
      options={REPEATS.map(([value, label]) => ({ value: value as string | null, label }))} />
  )

  // Nome, controle, se esta preenchido e se o campo existe neste projeto
  const fields: [string, ReactNode, boolean, boolean][] = [
    ['Responsáveis', assignee, hasOwner, true],
    ['Etiquetas', labelsButton, chosen.length > 0, true],
    ['Início', start, !!task.start, true],
    ['Prazo', due, !!task.due, true],
    ['Prioridade', priority, true, true],
    ['Tipo', kind, !!task.kind && task.kind !== 'Tarefa', true],
    ['Raia', lane, hasLane, lanes.length > 0],
    ['Sprint', sprint, !!task.sprint_id, sprints.length > 0],
    ['Pontos', points, !!task.points, sprints.length > 0],
    ['Solicitante', requester, !!task.requester, true],
    ['Repete', repeat, !!task.recurrence, true],
  ]
  const rest = fields.filter(([, , filled, exists]) => exists && !filled)
  const action = (icon: string, name: string) => <><Icon name={icon} size={16} />{name}</>
  const option = (icon: string, name: string, text: string, run: () => void) => (
    <button key={name} type="button" className="task-add-option" onClick={() => { add.setOpen(false); run() }}>
      <span><Icon name={icon} size={18} /></span><span><strong>{name}</strong><small>{text}</small></span>
    </button>
  )

  return (
    <>
      {canEdit && (
        <div className="task-actions">
          <div ref={add.containerRef} className="task-add">
            <button ref={add.triggerRef} type="button" className="task-action" aria-haspopup="true" aria-expanded={add.open}
              onClick={() => add.setOpen((v) => !v)}>{action('add', 'Adicionar')}</button>
            {add.open && (
              <div className="chip-pop task-add-menu" role="group" aria-label="Adicionar ao cartão">
                <header>
                  <strong>Adicionar ao cartão</strong>
                  <button type="button" className="add" aria-label="Fechar" title="Fechar" onClick={() => add.setOpen(false)}><Icon name="close" size={18} /></button>
                </header>
                {option('sell', 'Etiquetas', 'Organize e priorize', () => onLabeling(true))}
                {option('schedule', 'Datas', 'Data de início e prazo', () => setExtra((now) => [...now, 'Início', 'Prazo']))}
                {option('check_box', 'Checklist', 'Lista de passos', onChecklist)}
                {option('person_add', 'Responsáveis', 'Atribuir a pessoas', () => setExtra((now) => [...now, 'Responsáveis']))}
                {option('attach_file', 'Anexo', 'Arquivos da tarefa', onAttach)}
                {rest.filter(([name]) => !['Etiquetas', 'Início', 'Prazo', 'Responsáveis'].includes(name))
                  .map(([name]) => option('add', name, 'Mostrar este campo', () => setExtra((now) => [...now, name])))}
              </div>
            )}
          </div>
          <button type="button" className="task-action" aria-expanded={labeling} onClick={() => onLabeling(!labeling)}>{action('sell', 'Etiquetas')}</button>
          <Chip label="Datas" value={task.due ? day(task.due) : 'Sem prazo'} text="Datas" tone="task-action" icon={<Icon name="schedule" size={16} />}>
            {(close) => <Calendar value={task.due} onPick={(date) => { close(); if (date !== task.due) onChange({ due: date }) }} />}
          </Chip>
          <button type="button" className="task-action" onClick={onChecklist}>{action('check_box', 'Checklist')}</button>
          <Chip label="Atribuir" value={ownerNames || 'Ninguém'} text="Responsáveis" tone="task-action" icon={<Icon name="person_add" size={16} />}>
            {() => <AssigneePicker members={members} value={task.assignee_ids} onChange={(assignee_ids) => onChange({ assignee_ids })} />}
          </Chip>
        </div>
      )}
      <div className="task-facts" role="group" aria-label="Detalhes">
        {fields.filter(([name, , filled, exists]) => exists && (filled || extra.includes(name))).map(([name, control]) => (
          <div key={name} className="fact"><span>{name}</span>{control}</div>
        ))}
      </div>
      {task.created_at && <p className="created">Criada {createdBy ? `por ${createdBy} ` : ''}em {fullDate(task.created_at)}</p>}
    </>
  )
}
