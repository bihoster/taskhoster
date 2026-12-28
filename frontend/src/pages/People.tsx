import { useEffect, useState, type FormEvent } from 'react'
import { can } from '../access.ts'
import { api, type Access, type User } from '../api.ts'
import Groups from '../components/Groups.tsx'
import PermissionsModal from '../components/PermissionsModal.tsx'
import Icon from '../components/Icon.tsx'
import Modal from '../components/Modal.tsx'
import PageTitle from '../components/PageTitle.tsx'
import TablePagination from '../components/TablePagination.tsx'
import { clampPage, readStoredPageSize, storePageSize } from '../utils/pagination.ts'
import UserAvatar from '../components/UserAvatar.tsx'
import { useToast } from '../toast.ts'

export default function People({ me, access, onSaved }: { me: User; access: Access; onSaved: () => void }) {
  const manage = can(access, 'usuarios.gerenciar')
  const edit = can(access, 'permissoes.editar')
  const [tab, setTab] = useState<'users' | 'groups'>('users')
  const [permissionsOf, setPermissionsOf] = useState<User>()
  const toast = useToast()
  const [people, setPeople] = useState<User[]>([])
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(() => readStoredPageSize(10))
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')

  const load = () => api<User[]>(manage ? '/users' : '/users/names').then(setPeople).catch((e: Error) => setError(e.message))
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

  const current = clampPage(page, shown.length, pageSize)

  return (
    <>
      <PageTitle icon="group" subtitle="Quem pode entrar no sistema e o que cada um pode fazer.">Gerenciar usuários</PageTitle>
      {edit && (
        <div className="settings-tabs">
          {([['users', 'Usuários'], ['groups', 'Grupos']] as const).map(([key, label]) => (
            <button key={key} className={tab === key ? 'settings-tab settings-tab-active' : 'settings-tab'} onClick={() => setTab(key)}>{label}</button>
          ))}
        </div>
      )}
      {tab === 'groups' ? <Groups access={access} onSaved={onSaved} /> : (
      <div className="settings-section">
        <div className="toolbar">
          <input className="input" placeholder="Filtrar por nome ou e-mail..." aria-label="Filtrar usuários"
            value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1) }} />
          {manage && (
            <button className="btn btn-primary" onClick={() => { setError(''); setAdding(true) }}>
              <Icon name="person_add" size={18} />Novo usuário
            </button>
          )}
        </div>
        {error && !adding && <p className="auth-error" role="alert">{error}</p>}
        <table className="table people-table">
          <thead><tr><th>Nome</th><th>E-mail</th><th>Tipo</th><th>Situação</th><th /></tr></thead>
          <tbody>
            {shown.slice((current - 1) * pageSize, current * pageSize).map((p) => (
              <tr key={p.id}>
                <td><div className="flex-row gap-sm"><UserAvatar name={p.name} />{p.name}</div></td>
                <td>{p.email}</td>
                <td>{p.is_admin === undefined ? '' : p.is_admin ? 'Administrador' : 'Usuário'}</td>
                <td>{p.active === undefined ? '' : <span className="badge">{p.active ? 'Ativa' : 'Desativada'}</span>}</td>
                <td className="row-actions">
                  {edit && !p.is_admin && (
                    <button className="btn btn-secondary btn-sm" onClick={() => setPermissionsOf(p)}>Permissões</button>
                  )}
                  {manage && p.id !== me.id && (me.is_admin || !p.is_admin) && (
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
        {shown.length > 10 && (
          <TablePagination total={shown.length} page={current} pageSize={pageSize} onPageChange={setPage}
            onPageSizeChange={(size) => { setPageSize(size); storePageSize(size); setPage(1) }} />
        )}
      </div>
      )}
      {permissionsOf && (
        <PermissionsModal kind="user" id={permissionsOf.id} name={permissionsOf.name} access={access}
          onClose={() => setPermissionsOf(undefined)} onSaved={onSaved} />
      )}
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
