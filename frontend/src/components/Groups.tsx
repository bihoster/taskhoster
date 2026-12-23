import { useEffect, useState } from 'react'
import { api, type Access, type Group, type Person } from '../api.ts'
import { useToast } from '../toast.ts'
import ConfirmDialog from './ConfirmDialog.tsx'
import Icon from './Icon.tsx'
import Modal from './Modal.tsx'
import NameModal from './NameModal.tsx'
import PermissionsModal from './PermissionsModal.tsx'

export default function Groups({ access, onSaved }: { access: Access; onSaved: () => void }) {
  const toast = useToast()
  const [groups, setGroups] = useState<Group[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [adding, setAdding] = useState(false)
  const [membersOf, setMembersOf] = useState<number>()
  const [permissionsOf, setPermissionsOf] = useState<Group>()
  const [removing, setRemoving] = useState<Group>()
  const [error, setError] = useState('')
  const fail = (e: Error) => setError(e.message)

  const load = () => api<Group[]>('/groups').then(setGroups).catch(fail)
  useEffect(() => {
    load()
    api<Person[]>('/users/names').then(setPeople).catch(fail)
  }, [])

  async function run(action: () => Promise<unknown>, done: string) {
    setError('')
    try {
      await action()
      await load()
      toast(done)
      onSaved()
    } catch (e) {
      fail(e as Error)
    }
  }

  const editing = groups.find((g) => g.id === membersOf)
  return (
    <div className="settings-section">
      <div className="toolbar end">
        <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="group_add" size={18} />Novo grupo</button>
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <table className="table">
        <thead><tr><th>Grupo</th><th>Participantes</th><th /></tr></thead>
        <tbody>
          {groups.map((g) => (
            <tr key={g.id}>
              <td>{g.name}</td>
              <td>{g.is_default ? 'Todos os usuários' : g.members.length}</td>
              <td className="row-actions">
                <button className="btn btn-secondary btn-sm" onClick={() => setPermissionsOf(g)}>Permissões</button>
                {!g.is_default && <button className="btn btn-ghost btn-sm" onClick={() => setMembersOf(g.id)}>Participantes</button>}
                {!g.is_default && <button className="btn btn-danger btn-sm" onClick={() => setRemoving(g)}>Excluir</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {adding && (
        <NameModal title="Novo grupo" label="Nome do grupo" onClose={() => setAdding(false)}
          onSave={async (name) => { await api('/groups', 'POST', { name }); await load() }} />
      )}
      {editing && (
        <Modal title={`Participantes de ${editing.name}`} onClose={() => setMembersOf(undefined)}>
          {error && <p className="auth-error" role="alert">{error}</p>}
          {people.map((p) => {
            const inside = editing.members.includes(p.id)
            return (
              <label key={p.id} className="check">
                <input type="checkbox" checked={inside}
                  onChange={() => run(() => api(`/groups/${editing.id}/members/${p.id}`, inside ? 'DELETE' : 'PUT'), 'Grupo atualizado.')} />
                {p.name} ({p.email})
              </label>
            )
          })}
        </Modal>
      )}
      {permissionsOf && (
        <PermissionsModal kind="group" id={permissionsOf.id} name={permissionsOf.name} access={access}
          onClose={() => setPermissionsOf(undefined)} onSaved={onSaved} />
      )}
      {removing && (
        <ConfirmDialog title="Excluir grupo" message={`Excluir o grupo ${removing.name}? Quem está nele perde as permissões dele.`}
          confirmLabel="Excluir" onCancel={() => setRemoving(undefined)}
          onConfirm={() => { const g = removing; setRemoving(undefined); run(() => api(`/groups/${g.id}`, 'DELETE'), 'Grupo excluído.') }} />
      )}
    </div>
  )
}
