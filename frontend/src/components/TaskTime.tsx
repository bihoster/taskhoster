import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { api, type User } from '../api.ts'
import { duration } from '../format.ts'
import Icon from './Icon.tsx'

type Time = { seconds: number; running: boolean; people: { user_id: number; name: string; seconds: number }[]; corrections: { name: string; seconds: number; reason: string }[] }
type Props = { path: string; me: number; members: User[]; manage: boolean; canEdit: boolean; refresh: string; onChange: () => unknown }

/** Tempo trabalhado na tarefa, por pessoa, e a correção à mão. */
export default function TaskTime({ path, me, members, manage, canEdit, refresh, onChange }: Props) {
  const [time, setTime] = useState<Time>()
  const [fixing, setFixing] = useState(false)
  const [error, setError] = useState('')
  const load = useCallback(() => api<Time>(path).then(setTime).catch((e: Error) => setError(e.message)), [path])
  useEffect(() => { void load() }, [load, refresh])

  async function correct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const form = new FormData(event.currentTarget)
    try {
      await api(path, 'POST', { user_id: Number(form.get('user') ?? me), minutes: Number(form.get('minutes')), reason: String(form.get('reason')) })
      setFixing(false)
      await load()
      await onChange()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <section className="task-time">
      <h3><Icon name="timer" size={18} />Tempo</h3>
      <p>
        <strong>{duration(time?.seconds ?? 0)}</strong>
        {time?.running && <span className="task-time-running">contando agora</span>}
        {canEdit && !fixing && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFixing(true)}>Corrigir</button>}
      </p>
      <ul>
        {time?.people.map((p) => <li key={p.user_id}><span>{p.name}</span><span>{duration(p.seconds)}</span></li>)}
        {time?.corrections.map((c, i) => <li key={`c${i}`} className="muted"><span>Correção de {c.name}: {c.reason}</span><span>{duration(c.seconds)}</span></li>)}
      </ul>
      {fixing && (
        <form className="task-time-form" onSubmit={correct}>
          {manage && (
            <select className="input" name="user" aria-label="Pessoa" defaultValue={me}>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          )}
          <input className="input" name="minutes" type="number" required aria-label="Minutos (negativo tira)" placeholder="Minutos (negativo tira)" />
          <input className="input" name="reason" required minLength={3} maxLength={200} aria-label="Motivo" placeholder="Motivo" />
          <button className="btn btn-primary btn-sm">Salvar</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFixing(false)}>Cancelar</button>
        </form>
      )}
      {error && <p className="auth-error" role="alert">{error}</p>}
    </section>
  )
}
