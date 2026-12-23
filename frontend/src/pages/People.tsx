import { useEffect, useState, type FormEvent } from 'react'
import { api, type User } from '../api.ts'
import Icon from '../components/Icon.tsx'
import Modal from '../components/Modal.tsx'
import PageTitle from '../components/PageTitle.tsx'
import UserAvatar from '../components/UserAvatar.tsx'
import { useToast } from '../toast.ts'

export default function People({ me }: { me: User }) {
  const toast = useToast()
  const [people, setPeople] = useState<User[]>([])
  const [filter, setFilter] = useState('')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')

  const load = () => api<User[]>('/users').then(setPeople).catch((e: Error) => setError(e.message))
  useEffect(() => { load() }, [])

  async function run(action: () => Promise<unknown>, done: string) {
    setError('')
    try {
      await action()
      await load()
      toast(done)
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    if (await run(() => api('/users', 'POST', data), 'Usuário adicionado.')) setAdding(false)
  }

  const term = filter.trim().toLowerCase()
  const shown = people.filter((p) => `${p.name} ${p.email}`.toLowerCase().includes(term))

  return (
    <>
      <PageTitle icon="group" subtitle="Quem pode entrar no sistema.">Gerenciar usuários</PageTitle>
      <div className="settings-section">
        <div className="toolbar">
          <input className="input" placeholder="Filtrar por nome ou e-mail..." aria-label="Filtrar usuários"
            value={filter} onChange={(e) => setFilter(e.target.value)} />
          <button className="btn btn-primary" onClick={() => { setError(''); setAdding(true) }}>
            <Icon name="person_add" size={18} />Novo usuário
          </button>
        </div>
        {error && !adding && <p className="auth-error" role="alert">{error}</p>}
        <table className="table">
          <thead><tr><th>Nome</th><th>E-mail</th><th>Tipo</th><th>Situação</th><th /></tr></thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id}>
                <td><div className="flex-row gap-sm"><UserAvatar name={p.name} />{p.name}</div></td>
                <td>{p.email}</td>
                <td>{p.is_admin ? 'Administrador' : 'Usuário'}</td>
                <td><span className="badge">{p.active ? 'Ativa' : 'Desativada'}</span></td>
                <td>
                  {p.id !== me.id && (
                    <button className={p.active ? 'btn btn-ghost btn-sm' : 'btn btn-secondary btn-sm'}
                      onClick={() => run(() => api(`/users/${p.id}`, 'PATCH', { active: !p.active }), 'Situação atualizada.')}>
                      {p.active ? 'Desativar' : 'Reativar'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {adding && (
        <Modal title="Novo usuário" onClose={() => setAdding(false)}>
          <form className="auth-form" onSubmit={create}>
            <label className="field">Nome<input className="input" name="name" required minLength={2} /></label>
            <label className="field">E-mail<input className="input" name="email" type="email" required /></label>
            <label className="field">Senha inicial
              <input className="input" name="password" type="password" required minLength={10} autoComplete="new-password" />
            </label>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <div className="form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setAdding(false)}>Cancelar</button>
              <button className="btn btn-primary">Adicionar</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
