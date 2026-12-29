import { useEffect, useState } from 'react'
import { api, type Access, type Group, type Person, type Workspace } from '../api.ts'
import { useToast } from '../toast.ts'
import ConfirmDialog from './ConfirmDialog.tsx'
import Icon from './Icon.tsx'
import KebabMenu from './KebabMenu.tsx'
import Modal from './Modal.tsx'
import ModalWho from './ModalWho.tsx'
import NameModal from './NameModal.tsx'
import PermissionsModal from './PermissionsModal.tsx'
import UserAvatar from './UserAvatar.tsx'

/** Com área, os grupos dela, só com membros; sem área, os grupos gerais */
export default function Groups({ area, access, onSaved }: { area?: Workspace; access: Access; onSaved: () => void }) {
  const toast = useToast()
  const [groups, setGroups] = useState<Group[]>()
  const [people, setPeople] = useState<Person[]>([])
  const [adding, setAdding] = useState(false)
  const [membersOf, setMembersOf] = useState<number>()
  const [permissionsOf, setPermissionsOf] = useState<Group>()
  const [removing, setRemoving] = useState<Group>()
  const [error, setError] = useState('')
  const fail = (e: Error) => setError(e.message)

  const load = () => api<Group[]>(area ? `/groups?workspace_id=${area.id}` : '/groups').then(setGroups).catch(fail)
  useEffect(() => {
    load()
    api<Person[]>(area ? `/workspaces/${area.id}/members` : '/users/names').then(setPeople).catch(fail)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area?.id])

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

  const editing = groups?.find((g) => g.id === membersOf)
  const count = (g: Group) => (g.is_default ? 'Todos os usuários' : g.members.length === 1 ? '1 pessoa' : `${g.members.length} pessoas`)

  return (
    <div className="settings-section">
      <div className="toolbar end">
        <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="group_add" size={18} />Novo grupo</button>
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {groups?.length === 0 && <p className="muted">Nenhum grupo nesta área ainda.</p>}
      {!!groups?.length && (
        <table className="table">
          <thead><tr><th>Grupo</th><th>Participantes</th><th /></tr></thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.id}>
                <td>{g.name}</td>
                <td>{count(g)}</td>
                <td className="row-actions">
                  <KebabMenu floating>
                    {(close) => (
                      <>
                        <div className="kebab-menu-head"><strong>{g.name}</strong><span>{count(g)}</span></div>
                        <button type="button" onClick={() => { close(); setPermissionsOf(g) }}><Icon name="shield_person" size={18} />Permissões</button>
                        {!g.is_default && <button type="button" onClick={() => { close(); setMembersOf(g.id) }}><Icon name="group" size={18} />Participantes</button>}
                        {!g.is_default && <button type="button" className="danger divided" onClick={() => { close(); setRemoving(g) }}><Icon name="delete" size={18} />Excluir grupo</button>}
                      </>
                    )}
                  </KebabMenu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {adding && (
        <NameModal title={area ? `Novo grupo em ${area.name}` : 'Novo grupo'} label="Nome do grupo" onClose={() => setAdding(false)}
          onSave={async (name) => { await api('/groups', 'POST', { name, workspace_id: area?.id ?? null }); await load() }} />
      )}
      {editing && (
        <Modal title="Participantes do grupo" onClose={() => setMembersOf(undefined)}>
          <ModalWho name={editing.name} detail={count(editing)} group />
          {error && <p className="auth-error" role="alert">{error}</p>}
          <ul className="switch-list">
            {people.map((p) => {
              const inside = editing.members.includes(p.id)
              return (
                <li key={p.id}>
                  <label className="switch-row">
                    <UserAvatar name={p.name} />
                    <span className="switch-text"><strong>{p.name}</strong><small>{p.email}</small></span>
                    <input type="checkbox" role="switch" className="switch" aria-label={p.name} checked={inside}
                      onChange={() => void run(() => api(`/groups/${editing.id}/members/${p.id}`, inside ? 'DELETE' : 'PUT'), 'Grupo atualizado.')} />
                  </label>
                </li>
              )
            })}
          </ul>
        </Modal>
      )}
      {permissionsOf && (
        <PermissionsModal kind="group" id={permissionsOf.id} name={permissionsOf.name} area={area} isDefault={permissionsOf.is_default}
          access={access} onClose={() => setPermissionsOf(undefined)} onSaved={onSaved} />
      )}
      {removing && (
        <ConfirmDialog title="Excluir grupo" message={`Excluir o grupo ${removing.name}? Quem está nele perde as permissões dele.`}
          confirmLabel="Excluir" onCancel={() => setRemoving(undefined)}
          onConfirm={() => { const g = removing; setRemoving(undefined); void run(() => api(`/groups/${g.id}`, 'DELETE'), 'Grupo excluído.') }} />
      )}
    </div>
  )
}
