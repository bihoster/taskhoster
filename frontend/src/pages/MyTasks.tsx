import { useEffect, useState } from 'react'
import { api, type MyTask } from '../api.ts'
import { dueState } from '../components/Card.tsx'
import PageTitle from '../components/PageTitle.tsx'
import { day } from '../format.ts'

// Data de hoje no relogio da pessoa, no mesmo formato do prazo
const local = (days: number) => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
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
  useEffect(() => { api<MyTask[]>('/my-tasks').then(setTasks).catch((e: Error) => setError(e.message)) }, [])

  return (
    <>
      <PageTitle icon="task_alt" subtitle="O que está com você e ainda não terminou, em todas as áreas.">Minhas tarefas</PageTitle>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {tasks?.length === 0 && <p className="muted">Nada pendente com você.</p>}
      {group(tasks ?? []).map((g) => (
        <section key={g.name} className="mine-group">
          <h2>{g.name} <span>{g.items.length}</span></h2>
          <ul>
            {g.items.map((t) => (
              <li key={t.task_id}>
                <button type="button" onClick={() => onOpen(t)}>
                  <small>TH-{t.task_id}</small>
                  <strong>{t.title}</strong>
                  <span className="mine-where">{t.area === t.project ? t.area : `${t.area} / ${t.project}`} · {t.column}</span>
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
