import { useState, type FormEvent } from 'react'
import type { Sprint, Task } from '../api.ts'
import { day, isoToday } from '../format.ts'
import Icon from './Icon.tsx'
import Modal from './Modal.tsx'

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000)

function left(sprint: Sprint) {
  const today = isoToday()
  if (today < sprint.start) return `começa em ${day(sprint.start)}`
  const rest = days(today, sprint.end)
  if (rest < 0) return `terminou em ${day(sprint.end)}`
  return rest === 0 ? 'último dia' : `faltam ${rest} ${rest === 1 ? 'dia' : 'dias'}`
}

const isDone = (t: Task, doneColumn?: number) => !!t.done || t.column_id === doneColumn
// Arquivada sem terminar foi abandonada e nao conta
const inSprint = (tasks: Task[], id: number, doneColumn?: number) =>
  tasks.filter((t) => t.sprint_id === id && (!t.archived || isDone(t, doneColumn)))
const sum = (list: Task[]) => list.reduce((total, t) => total + (t.points ?? 0), 0)

/** Confere o que foi feito e decide o destino do que sobrou. */
export function CloseSprint({ sprint, sprints, tasks, doneColumn, onConfirm, onClose }: {
  sprint: Sprint; sprints: Sprint[]; tasks: Task[]; doneColumn?: number
  onConfirm: (moveTo: number | null) => Promise<unknown>; onClose: () => void
}) {
  const others = sprints.filter((s) => s.id !== sprint.id && !s.closed_at)
  const [moveTo, setMoveTo] = useState(String(others[0]?.id ?? ''))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const mine = inSprint(tasks, sprint.id, doneColumn)
  const done = mine.filter((t) => isDone(t, doneColumn))
  const pending = mine.filter((t) => !isDone(t, doneColumn))

  async function confirm() {
    setBusy(true)
    setError('')
    try {
      await onConfirm(moveTo ? Number(moveTo) : null)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal title={`Encerrar ${sprint.name}`} onClose={onClose}>
      <div className="close-numbers">
        <span><b>{done.length}</b>{done.length === 1 ? 'concluída' : 'concluídas'} · {sum(done)} pontos</span>
        <span><b>{pending.length}</b>sem terminar · {sum(pending)} pontos</span>
      </div>
      {pending.length > 0 && (
        <>
          <ul className="close-list">
            {pending.map((t) => <li key={t.id}><small>TH-{t.id}</small><span>{t.title}</span><em>{t.points ?? '-'}</em></li>)}
          </ul>
          <label className="close-target">O que não terminou
            <select className="input" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
              {others.map((s) => <option key={s.id} value={s.id}>Vai para {s.name}</option>)}
              <option value="">Volta para a fila, fora de sprint</option>
            </select>
          </label>
        </>
      )}
      <p className="muted">Os números ficam guardados. Um sprint encerrado não pode ser reaberto.</p>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="rule-actions">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void confirm()}>Encerrar sprint</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
      </div>
    </Modal>
  )
}

/** Resumo do sprint ativo em cima do quadro. */
export function SprintBar({ sprint, tasks, doneColumn, only, onOnly, onClose }: {
  sprint: Sprint; tasks: Task[]; doneColumn?: number; only: boolean; onOnly: (only: boolean) => void
  // So quem organiza o quadro encerra
  onClose?: () => void
}) {
  const mine = inSprint(tasks, sprint.id, doneColumn)
  const done = mine.filter((t) => isDone(t, doneColumn))
  const [total, finished] = [sum(mine), sum(done)]
  const unsized = mine.filter((t) => !t.points).length

  return (
    <section className="sprint-bar" aria-label="Sprint ativo">
      <div className="sprint-name">
        <strong><Icon name="sprint" size={18} />{sprint.name}</strong>
        <small>{day(sprint.start)} a {day(sprint.end)} · {left(sprint)}</small>
      </div>
      {sprint.goal && <p className="sprint-goal" title={sprint.goal}>{sprint.goal}</p>}
      <div className="sprint-progress">
        <span><b>{finished}</b> de {total} pontos · {done.length} de {mine.length} tarefas{unsized > 0 && ` · ${unsized} sem pontos`}</span>
        <span className="sprint-track" role="progressbar" aria-label="Pontos concluídos" aria-valuemin={0} aria-valuemax={total || 1} aria-valuenow={finished}>
          <span style={{ width: `${total ? (finished / total) * 100 : 0}%` }} />
        </span>
      </div>
      <div className="segmented" role="group" aria-label="Quais tarefas aparecem">
        <button type="button" aria-pressed={!only} onClick={() => onOnly(false)}>Todas</button>
        <button type="button" aria-pressed={only} onClick={() => onOnly(true)}>Só este sprint</button>
      </div>
      {onClose && <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>Encerrar sprint</button>}
    </section>
  )
}

type Draft = { id?: number; name: string; goal: string; start: string; end: string }

type Props = {
  sprints: Sprint[]
  onSave: (draft: Draft & { active?: boolean }) => Promise<unknown>
  onDelete: (id: number) => Promise<unknown>
  onClose: () => void
}

// Sugestao de duas semanas a partir de hoje
const fresh = (count: number): Draft => ({ name: `Sprint ${count + 1}`, goal: '', start: isoToday(), end: isoToday(13) })

export default function Sprints({ sprints, onSave, onDelete, onClose }: Props) {
  const [draft, setDraft] = useState(() => fresh(sprints.length))
  const [removing, setRemoving] = useState<number>()
  const [error, setError] = useState('')
  const set = (change: Partial<Draft>) => setDraft((d) => ({ ...d, ...change }))

  async function run(action: () => Promise<unknown>, next?: Draft) {
    setError('')
    try {
      await action()
      if (next) setDraft(next)
      setRemoving(undefined)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  function save(event: FormEvent) {
    event.preventDefault()
    void run(() => onSave(draft), fresh(draft.id ? sprints.length : sprints.length + 1))
  }

  return (
    <Modal title="Sprints" onClose={onClose} wide>
      <p className="muted">Um sprint é um ciclo com começo, fim e objetivo. Só um fica ativo por vez, e é o que aparece em cima do quadro.</p>
      {sprints.length > 0 && (
        <ul className="rule-list">
          {sprints.map((s) => (
            <li key={s.id}>
              <Icon name="sprint" size={18} />
              <span>
                <strong>{s.name}{s.active && <em className="sprint-tag">Ativo</em>}</strong>
                <small>{day(s.start)} a {day(s.end)}{s.goal && ` · ${s.goal}`}</small>
                {s.result && <small>Encerrado: {s.result.done_points} de {s.result.planned_points} pontos · {s.result.done_tasks} de {s.result.planned_tasks} tarefas</small>}
              </span>
              {!s.closed_at && (
                <>
                  {!s.active && <button type="button" className="btn btn-ghost btn-sm" onClick={() => void run(() => onSave({ ...s, active: true }))}>Ativar</button>}
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDraft({ id: s.id, name: s.name, goal: s.goal, start: s.start, end: s.end })}>Editar</button>
                  <button type="button" className="btn btn-ghost btn-sm" onBlur={() => setRemoving(undefined)}
                    onClick={() => (removing === s.id ? void run(() => onDelete(s.id)) : setRemoving(s.id))}>
                    {removing === s.id ? 'Confirmar exclusão' : 'Excluir'}
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <form className="rule-form" onSubmit={save}>
        <label>Nome
          <input className="input" value={draft.name} maxLength={60} required onChange={(e) => set({ name: e.target.value })} />
        </label>
        <label>Objetivo (opcional)
          <input className="input" value={draft.goal} maxLength={300} placeholder="O que este sprint precisa entregar" onChange={(e) => set({ goal: e.target.value })} />
        </label>
        <label>Começa em
          <input className="input" type="date" value={draft.start} required onChange={(e) => set({ start: e.target.value })} />
        </label>
        <label>Termina em
          <input className="input" type="date" value={draft.end} min={draft.start} required onChange={(e) => set({ end: e.target.value })} />
        </label>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="rule-actions">
          <button type="submit" className="btn btn-primary">{draft.id ? 'Salvar alteração' : 'Criar sprint'}</button>
          {draft.id && <button type="button" className="btn btn-ghost" onClick={() => setDraft(fresh(sprints.length))}>Cancelar</button>}
        </div>
      </form>
    </Modal>
  )
}
