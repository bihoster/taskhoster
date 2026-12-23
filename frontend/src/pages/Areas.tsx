import { useEffect, useState, type FormEvent } from 'react'
import { api, type User, type Workspace } from '../api.ts'

export default function Areas({ onChange }: { onChange: () => void }) {
  const [areas, setAreas] = useState<Workspace[]>([])
  const [people, setPeople] = useState<User[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [members, setMembers] = useState<number[]>([])
  const [error, setError] = useState('')

  const fail = (e: Error) => setError(e.message)
  const loadAreas = () => api<Workspace[]>('/workspaces/all').then(setAreas).catch(fail)

  useEffect(() => {
    loadAreas()
    api<User[]>('/users').then(setPeople).catch(fail)
  }, [])

  // O administrador so le os participantes de areas de que participa
  async function choose(id: number) {
    setError('')
    setSelected(id)
    setMembers([])
    try {
      setMembers((await api<User[]>(`/workspaces/${id}/members`)).map((u) => u.id))
    } catch {
      setError('Você não participa desta área. Marque o seu nome para entrar.')
    }
  }

  async function toggle(userId: number, inside: boolean) {
    setError('')
    try {
      if (inside) await api(`/workspaces/${selected}/members/${userId}`, 'DELETE')
      else await api(`/workspaces/${selected}/members`, 'POST', { user_id: userId })
      await choose(selected!)
      onChange()
    } catch (e) {
      fail(e as Error)
    }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    setError('')
    try {
      await api('/workspaces', 'POST', Object.fromEntries(new FormData(form)))
      form.reset()
      await loadAreas()
      onChange()
    } catch (e) {
      fail(e as Error)
    }
  }

  return (
    <>
      <h1>Áreas de trabalho</h1>
      <p className="subtitle">Cada equipe tem a sua. Quem não participa não vê.</p>
      <form className="box row" onSubmit={create}>
        <label>Nome da área<input name="name" required minLength={2} /></label>
        <button className="primary">Criar área</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="chips">
        {areas.map((a) => (
          <button key={a.id} className={a.id === selected ? 'primary' : 'ghost'} onClick={() => choose(a.id)}>{a.name}</button>
        ))}
      </div>
      {selected !== null && (
        <div className="box">
          <strong>Quem participa</strong>
          {people.map((p) => (
            <label key={p.id} className="check">
              <input type="checkbox" checked={members.includes(p.id)} onChange={() => toggle(p.id, members.includes(p.id))} />
              {p.name} ({p.email})
            </label>
          ))}
        </div>
      )}
    </>
  )
}
