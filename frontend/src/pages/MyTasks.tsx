import { useEffect, useState, type DragEvent } from 'react'
import { api, type Access, type MyTask, type Workspace } from '../api.ts'
import { dueState } from '../components/Card.tsx'
import Icon from '../components/Icon.tsx'
import PageTitle from '../components/PageTitle.tsx'
import MyBoards from '../components/MyBoards.tsx'
import { useToast } from '../toast.ts'
import { day, shortDay } from '../format.ts'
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

export function group(tasks: MyTask[], keepEmpty = false) {
  const [today, week] = [local(0), local(7)]
  return ([
    ['Atrasadas', (t: MyTask) => !!t.due && t.due < today],
    ['Hoje', (t: MyTask) => t.due === today],
    ['Próximos 7 dias', (t: MyTask) => !!t.due && t.due > today && t.due <= week],
    ['Depois', (t: MyTask) => !!t.due && t.due > week],
    ['Sem prazo', (t: MyTask) => !t.due],
  ] as const).map(([name, match]) => ({ name, items: tasks.filter(match) })).filter((g) => keepEmpty || g.items.length)
}

// Grupos em que da para soltar um cartao, e o prazo que ele passa a ter
const DROP: Record<string, () => string | null> = { 'Hoje': () => local(0), 'Próximos 7 dias': () => local(7), 'Sem prazo': () => null }
const CARD = 'application/x-th-mine'

const where = (t: MyTask) => (t.area === t.project ? t.area : `${t.area} / ${t.project}`)

type Props = { onOpen: (task: MyTask) => void; areas: Workspace[]; access: Access; onBoard: (areaId: number, projectId: number) => void }

/** Inicio da pessoa: o que esta com ela, de todas as areas, e os quadros logo abaixo. */
export default function MyTasks({ onOpen, areas, access, onBoard }: Props) {
  const toast = useToast()
  const [view, setView] = useState(() => localStorage.getItem('th_home_view') ?? 'board')
  const [over, setOver] = useState('')
  const [tasks, setTasks] = useState<MyTask[]>()
  const [error, setError] = useState('')
  // Clicar num cartao de resumo mostra so aquele grupo; clicar de novo mostra tudo
  const [only, setOnly] = useState('')
  const load = () => api<MyTask[]>('/my-tasks').then((found) => { setTasks(keep<MyTask[] | undefined>(found)); setError('') })
  useEffect(() => { load().catch((e: Error) => setError(e.message)) }, [])
  useAutoRefresh(() => void load().catch(() => undefined))

  const groups = group(tasks ?? [])

  function choose(next: string) {
    setView(next)
    localStorage.setItem('th_home_view', next)
  }

  // Soltar num grupo muda o prazo; o cartao anda antes da resposta do servidor
  async function drop(event: DragEvent, name: string) {
    event.preventDefault()
    setOver('')
    const task = tasks?.find((t) => t.task_id === Number(event.dataTransfer.getData(CARD)))
    const due = DROP[name]()
    if (!task || group([task])[0].name === name) return
    setTasks((now) => now?.map((t) => (t.task_id === task.task_id ? { ...t, due } : t)))
    try {
      await api(`/workspaces/${task.workspace_id}/tasks/${task.task_id}`, 'PATCH', { due })
      toast(due ? `Prazo alterado para ${day(due)}.` : 'Prazo removido.')
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
    await load().catch(() => undefined)
  }

  return (
    <>
      <PageTitle icon="home" subtitle="O que está com você e ainda não terminou, em todas as áreas.">Início</PageTitle>
      <div className="home-switch" role="group" aria-label="Como ver as suas tarefas">
        {([['board', 'view_kanban', 'Quadro'], ['list', 'view_list', 'Lista']] as const).map(([key, icon, label]) => (
          <button key={key} type="button" aria-pressed={view === key} onClick={() => choose(key)}><Icon name={icon} size={16} />{label}</button>
        ))}
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {tasks?.length === 0 && <p className="muted">Nada pendente com você.</p>}
      {view === 'board' && !!tasks?.length && (
        <div className="home-board">
          {group(tasks, true).map((g) => (
            <section key={g.name} aria-label={g.name} className={`home-column mine-group ${LOOK[g.name][1]}${over === g.name ? ' over' : ''}`}
              onDragOver={(e) => { if (DROP[g.name] && e.dataTransfer.types.includes(CARD)) { e.preventDefault(); setOver(g.name) } }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver('') }}
              onDrop={(e) => void drop(e, g.name)}>
              <h2>{g.name} <span>{g.items.length}</span></h2>
              <div>
                {g.items.map((t) => (
                  <button key={t.task_id} type="button" className="card" data-task={t.task_id} title={`TH-${t.task_id}`} draggable onClick={() => onOpen(t)}
                    onDragStart={(e) => { e.dataTransfer.setData(CARD, String(t.task_id)); e.dataTransfer.effectAllowed = 'move' }}>
                    <strong>{t.title}</strong>
                    <span className="home-where" title={where(t)}>{where(t)}</span>
                    <span className="card-badges">
                      {t.due && <span className={`card-due ${dueState(t.due, false)[0]}`}><Icon name="schedule" size={14} />{shortDay(t.due)}</span>}
                      {/* A prioridade media e o padrao e fica fora do cartao, como no quadro */}
                      {t.priority !== 'Média' && (
                        <span className={`card-priority ${PRIORITY[t.priority]?.[1]}`} title={`Prioridade ${t.priority.toLowerCase()}`}>
                          <Icon name={PRIORITY[t.priority]?.[0] ?? 'drag_handle'} size={16} />
                        </span>
                      )}
                      <span>{t.column}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      {view === 'list' && groups.length > 0 && (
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
      {view === 'list' && groups.filter((g) => !only || g.name === only).map((g) => (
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
                  <span className="mine-where">{where(t)}</span>
                  <span className="mine-column">{t.column}</span>
                  <span className="mine-due">{t.due && <span className={`card-due ${dueState(t.due, false)[0]}`}>{day(t.due)}</span>}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <MyBoards areas={areas} access={access} onOpen={onBoard} />
    </>
  )
}
