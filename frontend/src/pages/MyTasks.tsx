import { useEffect, useState } from 'react'
import { api, type MyTask } from '../api.ts'
import { dueState } from '../components/Card.tsx'
import Icon from '../components/Icon.tsx'
import PageTitle from '../components/PageTitle.tsx'
import { day } from '../format.ts'
import { keep, useAutoRefresh } from '../hooks/useAutoRefresh.ts'

// Data de hoje no relogio da pessoa, no mesmo formato do prazo
const local = (days: number) => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const LOOK: Record<string, [icon: string, tone: string]> = {
  'Atrasadas': ['event_busy', 'late'], 'Hoje': ['today', 'today'], 'Próximos 7 dias': ['upcoming', 'week'],
  'Depois': ['event', 'after'], 'Sem prazo': ['event_note', 'none'],
}
const PRIORITY: Record<string, [icon: string, level: string]> = {
  Alta: ['keyboard_double_arrow_up', 'high'], 'Média': ['drag_handle', 'medium'], Baixa: ['keyboard_arrow_down', 'low'],
}

export function group(tasks: MyTask[]) {
  const [today, week] = [local(0), local(7)]
  return ([
    ['Atrasadas', (t: MyTask) => !!t.due && t.due < today],
    ['Hoje', (t: MyTask) => t.due === today],
    ['Próximos 7 dias', (t: MyTask) => !!t.due && t.due > today && t.due <= week],
    ['Depois', (t: MyTask) => !!t.due && t.due > week],
    ['Sem prazo', (t: MyTask) => !t.due],
  ] as const).map(([name, match]) => ({ name, items: tasks.filter(match) })).filter((g) => g.items.length)
}

/** Tudo que esta com a pessoa, de todas as areas, na ordem do que vence primeiro. */
export default function MyTasks({ onOpen }: { onOpen: (task: MyTask) => void }) {
  const [tasks, setTasks] = useState<MyTask[]>()
  const [error, setError] = useState('')
  // Clicar num cartao de resumo mostra so aquele grupo; clicar de novo mostra tudo
  const [only, setOnly] = useState('')
  const load = () => api<MyTask[]>('/my-tasks').then((found) => { setTasks(keep<MyTask[] | undefined>(found)); setError('') })
  useEffect(() => { load().catch((e: Error) => setError(e.message)) }, [])
  useAutoRefresh(() => void load().catch(() => undefined))

  const groups = group(tasks ?? [])

  return (
    <>
      <PageTitle icon="task_alt" subtitle="O que está com você e ainda não terminou, em todas as áreas.">Minhas tarefas</PageTitle>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {tasks?.length === 0 && <p className="muted">Nada pendente com você.</p>}
      {groups.length > 0 && (
        <div className="audit-stats">
          {groups.map((g) => (
            <button key={g.name} type="button" className={`audit-stat mine-stat ${LOOK[g.name][1]}`} aria-pressed={only === g.name}
              onClick={() => setOnly(only === g.name ? '' : g.name)}>
              <span className="audit-stat-icon"><Icon name={LOOK[g.name][0]} size={22} /></span>
              <span>
                <span className="audit-stat-value">{g.items.length}</span>
                <span className="audit-stat-label">{g.name}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      {groups.filter((g) => !only || g.name === only).map((g) => (
        <section key={g.name} className={`mine-group ${LOOK[g.name][1]}`}>
          <h2>{g.name} <span>{g.items.length}</span></h2>
          <ul>
            {g.items.map((t) => (
              <li key={t.task_id}>
                <button type="button" onClick={() => onOpen(t)}>
                  <span className={`card-priority ${PRIORITY[t.priority]?.[1]}`} title={`Prioridade ${t.priority.toLowerCase()}`}>
                    <Icon name={PRIORITY[t.priority]?.[0] ?? 'drag_handle'} size={18} />
                  </span>
                  <span className="mine-name"><strong>{t.title}</strong><small>TH-{t.task_id}</small></span>
                  <span className="mine-where">{t.area === t.project ? t.area : `${t.area} / ${t.project}`}</span>
                  <span className="mine-column">{t.column}</span>
                  <span className="mine-due">{t.due && <span className={`card-due ${dueState(t.due, false)[0]}`}>{day(t.due)}</span>}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}
