import { useEffect, useState } from 'react'
import { api, type Access, type Group, type Person, type Workspace } from '../api.ts'
import { plain } from '../format.ts'
import { useToast } from '../toast.ts'
import AreaIcon from './AreaIcon.tsx'
import ConfirmDialog from './ConfirmDialog.tsx'
import Icon from './Icon.tsx'
import KebabMenu from './KebabMenu.tsx'
import Modal from './Modal.tsx'
import ModalWho from './ModalWho.tsx'
import NameModal from './NameModal.tsx'
import PermissionsModal from './PermissionsModal.tsx'
import UserAvatar from './UserAvatar.tsx'

type Props = {
  /** Com área, mostra os grupos com acesso a ela; sem área, todos os grupos, onde se cria e configura */
  area?: Workspace
  /** Áreas que quem está mexendo pode dar a um grupo */
  areas: Workspace[]
  /** Pode incluir e tirar grupos da área */
  link: boolean
  /** Pode mexer em permissões */
  permissions: boolean
  access: Access; onSaved: () => unknown
}

const people = (n: number) => (n === 1 ? '1 pessoa' : `${n} pessoas`)

export default function Groups({ area, areas, link, permissions, access, onSaved }: Props) {
  const toast = useToast()
  const [groups, setGroups] = useState<Group[]>()
  const [names, setNames] = useState<Person[]>([])
  const [filter, setFilter] = useState('')
  const [adding, setAdding] = useState(false)
  const [membersOf, setMembersOf] = useState<number>()
  const [areasOf, setAreasOf] = useState<number>()
  const [permissionsOf, setPermissionsOf] = useState<{ group: Group; area?: Workspace }>()
  const [removing, setRemoving] = useState<Group>()
  const [error, setError] = useState('')
  const fail = (e: Error) => setError(e.message)

  const load = () => api<Group[]>(area ? `/workspaces/${area.id}/groups` : '/groups').then(setGroups).catch(fail)
  useEffect(() => {
    load()
    if (!area) api<Person[]>('/users/names').then(setNames).catch(fail)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area?.id])

  async function run(action: () => Promise<unknown>, done: string) {
    setError('')
    try {
      await action()
      await load()
      await onSaved()
      toast(done)
    } catch (e) {
      fail(e as Error)
    }
  }

  const count = (g: Group) => (g.is_default ? 'Todos os usuários' : people(g.members.length))
  const areaNames = (g: Group) => areas.filter((a) => g.areas.includes(a.id)).map((a) => a.name).join(', ')
  // Na área aparecem só os grupos que entram nela; os outros ficam na janela de adicionar
  const listed = area ? groups?.filter((g) => g.areas.includes(area.id)) : groups
  const shown = listed?.filter((g) => plain(g.name).includes(plain(filter.trim())))
  const editing = groups?.find((g) => g.id === membersOf)
  const placing = groups?.find((g) => g.id === areasOf)

  const toggleArea = (group: Group, workspaceId: number) => void run(
    () => api(`/workspaces/${workspaceId}/groups/${group.id}`, group.areas.includes(workspaceId) ? 'DELETE' : 'PUT'), 'Grupo atualizado.')

  return (
    <div className="settings-section">
      <div className="toolbar">
        <div className="flex-row gap-sm people-filters">
          <input className="input" type="search" placeholder="Filtrar por nome do grupo..." aria-label="Filtrar grupos"
            value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        {(!area || (link && !area.public)) && (
          <button className="btn btn-primary" onClick={() => setAdding(true)}>
            <Icon name="group_add" size={18} />{area ? 'Adicionar grupo' : 'Novo grupo'}
          </button>
        )}
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {listed?.length === 0 && <p className="muted">{area ? 'Nenhum grupo tem acesso a esta área ainda.' : 'Nenhum grupo ainda.'}</p>}
      {!!listed?.length && shown?.length === 0 && <p className="muted">Nenhum grupo encontrado.</p>}
      {!!shown?.length && (
        <table className="table">
          <thead><tr><th>Grupo</th><th>Participantes</th>{!area && <th>Áreas com acesso</th>}<th /></tr></thead>
          <tbody>
            {shown.map((g) => (
              <tr key={g.id}>
                <td>{g.name}</td>
                <td>{count(g)}</td>
                {!area && <td>{g.is_default ? '' : areaNames(g) || <span className="muted">Nenhuma</span>}</td>}
                <td className="row-actions">
                  {(permissions || (area && link)) && (
                    <KebabMenu floating>
                      {(close) => (
                        <>
                          <div className="kebab-menu-head"><strong>{g.name}</strong><span>{count(g)}</span></div>
                          {permissions && (
                            <button type="button" onClick={() => { close(); setPermissionsOf({ group: g, area }) }}>
                              <Icon name="shield_person" size={18} />{area ? 'Permissões nesta área' : 'Permissões gerais'}
                            </button>
                          )}
                          {!area && !g.is_default && <>
                            <button type="button" onClick={() => { close(); setMembersOf(g.id) }}><Icon name="group" size={18} />Participantes</button>
                            <button type="button" onClick={() => { close(); setAreasOf(g.id) }}><Icon name="workspaces" size={18} />Áreas do grupo</button>
                            <button type="button" className="danger divided" onClick={() => { close(); setRemoving(g) }}><Icon name="delete" size={18} />Excluir grupo</button>
                          </>}
                          {area && link && !area.public && (
                            <button type="button" className="danger divided" onClick={() => { close(); setRemoving(g) }}><Icon name="group_remove" size={18} />Tirar da área</button>
                          )}
                        </>
                      )}
                    </KebabMenu>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {adding && !area && (
        <NameModal title="Novo grupo" label="Nome do grupo" onClose={() => setAdding(false)}
          onSave={async (name) => { await api('/groups', 'POST', { name }); await load() }} />
      )}
      {adding && area && (
        <Modal title="Adicionar grupo" onClose={() => setAdding(false)}>
          <p className="muted modal-count">Quem está no grupo passa a participar de {area.name}. Os grupos são criados em Gerenciar usuários.</p>
          {error && <p className="auth-error" role="alert">{error}</p>}
          {groups?.length === 0 && <p className="muted">Nenhum grupo criado ainda.</p>}
          <ul className="switch-list">
            {groups?.map((g) => (
              <li key={g.id}>
                <label className="switch-row">
                  <span className="switch-text"><strong>{g.name}</strong><small>{count(g)}</small></span>
                  <input type="checkbox" role="switch" className="switch" aria-label={g.name} checked={g.areas.includes(area.id)}
                    onChange={() => toggleArea(g, area.id)} />
                </label>
              </li>
            ))}
          </ul>
        </Modal>
      )}
      {editing && (
        <Modal title="Participantes do grupo" onClose={() => setMembersOf(undefined)}>
          <ModalWho name={editing.name} detail={count(editing)} group />
          {error && <p className="auth-error" role="alert">{error}</p>}
          <ul className="switch-list">
            {names.map((p) => {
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
      {placing && (
        <Modal title="Áreas do grupo" onClose={() => setAreasOf(undefined)}>
          <ModalWho name={placing.name} detail={count(placing)} group />
          <p className="muted modal-count">Quem está no grupo participa das áreas ligadas. A mudança vale na hora.</p>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <ul className="switch-list">
            {areas.map((a) => {
              const inside = placing.areas.includes(a.id)
              return (
                <li key={a.id}>
                  <div className="switch-row">
                    <AreaIcon area={a} />
                    <span className="switch-text"><strong>{a.name}</strong><small>{inside ? 'O grupo tem acesso' : 'Sem acesso'}</small></span>
                    {inside && permissions && (
                      <button type="button" className="btn btn-ghost btn-sm" aria-label={`Permissões em ${a.name}`}
                        onClick={() => { setAreasOf(undefined); setPermissionsOf({ group: placing, area: a }) }}>Permissões</button>
                    )}
                    <input type="checkbox" role="switch" className="switch" aria-label={a.name} checked={inside} onChange={() => toggleArea(placing, a.id)} />
                  </div>
                </li>
              )
            })}
          </ul>
        </Modal>
      )}
      {permissionsOf && (
        <PermissionsModal kind="group" id={permissionsOf.group.id} name={permissionsOf.group.name} area={permissionsOf.area}
          isDefault={permissionsOf.group.is_default} access={access} onClose={() => setPermissionsOf(undefined)} onSaved={() => void onSaved()} />
      )}
      {removing && (
        <ConfirmDialog title={area ? 'Tirar da área' : 'Excluir grupo'} confirmLabel={area ? 'Tirar' : 'Excluir'}
          message={area ? `Quem só entra em ${area.name} pelo grupo ${removing.name} perde o acesso. Quem foi convidado direto continua.`
            : `Excluir o grupo ${removing.name}? Quem está nele perde as permissões e as áreas que vinham dele.`}
          onCancel={() => setRemoving(undefined)}
          onConfirm={() => {
            const g = removing
            setRemoving(undefined)
            void run(() => api(area ? `/workspaces/${area.id}/groups/${g.id}` : `/groups/${g.id}`, 'DELETE'),
              area ? 'Grupo tirado da área.' : 'Grupo excluído.')
          }} />
      )}
    </div>
  )
}
