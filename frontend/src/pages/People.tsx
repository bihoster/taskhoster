import { useEffect, useState, type FormEvent } from 'react'
import { api, type User } from '../api.ts'

export default function People({ me }: { me: User }) {
  const [people, setPeople] = useState<User[]>([])
  const [error, setError] = useState('')

  const load = () => api<User[]>('/users').then(setPeople).catch((e: Error) => setError(e.message))
  useEffect(() => { load() }, [])

  async function run(action: () => Promise<unknown>) {
    setError('')
    try {
      await action()
      await load()
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    if (await run(() => api('/users', 'POST', Object.fromEntries(new FormData(form))))) form.reset()
  }

  return (
    <>
      <h1>Pessoas</h1>
      <p className="subtitle">Quem pode entrar no sistema.</p>
      <form className="box row" onSubmit={create}>
        <label>Nome<input name="name" required minLength={2} /></label>
        <label>E-mail<input name="email" type="email" required /></label>
        <label>Senha inicial<input name="password" type="password" required minLength={10} autoComplete="new-password" /></label>
        <button className="primary">Adicionar</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      <table>
        <thead><tr><th>Nome</th><th>E-mail</th><th>Situação</th><th /></tr></thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.id}>
              <td>{p.name}{p.is_admin && ' (administrador)'}</td>
              <td>{p.email}</td>
              <td>{p.active ? 'Ativa' : 'Desativada'}</td>
              <td>
                {p.id !== me.id && (
                  <button className="ghost" onClick={() => run(() => api(`/users/${p.id}`, 'PATCH', { active: !p.active }))}>
                    {p.active ? 'Desativar' : 'Reativar'}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
