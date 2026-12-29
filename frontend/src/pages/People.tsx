import { useEffect, useState } from 'react'
import { can, canSomewhere } from '../access.ts'
import { api, type Access, type User, type Workspace } from '../api.ts'
import AddPerson from '../components/AddPerson.tsx'
import ConfirmDialog from '../components/ConfirmDialog.tsx'
import Groups from '../components/Groups.tsx'
import PeopleTable, { type RowAction } from '../components/PeopleTable.tsx'
import PersonAreas from '../components/PersonAreas.tsx'
import PermissionsModal from '../components/PermissionsModal.tsx'
import Icon from '../components/Icon.tsx'
import PageTitle from '../components/PageTitle.tsx'
import TablePagination from '../components/TablePagination.tsx'
import { clampPage, readStoredPageSize, storePageSize } from '../utils/pagination.ts'
import { useToast } from '../toast.ts'
import { plain } from '../format.ts'

type Props = {
  me: User; access: Access; areas: Workspace[]
  /** Area do filtro; sem ela a tela mostra todas as contas */
  area?: Workspace
  onArea: (id?: number) => void
  onSaved: () => unknown; onLeft: () => void
}

export default function People({ me, access, areas, area, onArea, onSaved, onLeft }: Props) {
  const manage = can(access, 'usuarios.gerenciar')
  const editAll = can(access, 'permissoes.editar')
  // Dentro da área, quem a administra também mexe nas permissões e nos grupos dela
  const edit = editAll || (!!area && can(access, 'area.permissoes', area.id))
  const everyone = manage || editAll
  const invite = !!area && !area.public && can(access, 'area.participantes', area.id)
  const groupsTab = edit || (!!area && can(access, 'area.participantes', area.id))
  const [outside, setOutside] = useState(false)
  const [removing, setRemoving] = useState<User>()
  const [disabling, setDisabling] = useState<User>()
  const [areasOf, setAreasOf] = useState<User>()
  const open = areas.filter((a) => !a.public && can(access, 'area.participantes', a.id))
  const canAdd = manage || invite
  const [tab, setTab] = useState<'users' | 'groups'>('users')
  const [permissionsOf, setPermissionsOf] = useState<User>()
  const toast = useToast()
  const [people, setPeople] = useState<User[]>([])
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(() => readStoredPageSize(10))
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')

  const load = () => api<User[]>(area ? `/workspaces/${area.id}/members` : manage ? '/users' : '/users/names')
    .then((list) => { setPeople(list); setOutside(false) })
    .catch((e: Error) => { setPeople([]); if (area) setOutside(true); else setError(e.message) })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [area?.id])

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

  const setActive = (person: User, active: boolean) =>
    void run(() => api(`/users/${person.id}`, 'PATCH', { active }), 'Situação atualizada.')

  async function remove(person: User) {
    setRemoving(undefined)
    setError('')
    try {
      await api(`/workspaces/${area!.id}/members/${person.id}`, 'DELETE')
      await onSaved()
      if (person.id === me.id) {
        toast('Você saiu da área.')
        onLeft()
      } else await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  function actions(p: User): RowAction[] {
    const list: RowAction[] = []
    if (edit && !p.is_admin) list.push({ label: area ? 'Permissões nesta área' : 'Permissões gerais', icon: 'shield_person', run: () => setPermissionsOf(p) })
    if (canSomewhere(access, 'area.participantes')) list.push({ label: 'Áreas em que participa', icon: 'workspaces', run: () => setAreasOf(p) })
    if (invite && p.invited !== false) list.push({ label: p.id === me.id ? 'Sair da área' : 'Remover da área', icon: p.id === me.id ? 'logout' : 'person_remove', danger: true, run: () => setRemoving(p) })
    if (manage && p.id !== me.id && (me.is_admin || !p.is_admin)) {
      list.push({ label: p.active ? 'Desativar conta' : 'Reativar conta', icon: p.active ? 'block' : 'check_circle', danger: p.active,
        run: () => (p.active ? setDisabling(p) : setActive(p, true)) })
    }
    return list
  }

  const term = plain(filter.trim())
  const shown = people.filter((p) => plain(`${p.name} ${p.email ?? ''}`).includes(term))

  const current = clampPage(page, shown.length, pageSize)

  return (
    <div className="area-page">
      <PageTitle icon="group" subtitle={!area ? 'Quem pode entrar no sistema e o que cada um pode fazer.'
        : area.public ? `A área ${area.name} é pública: todos os usuários do task têm acesso.`
          : `Quem participa vê os projetos e cartões da área ${area.name}.`}>
        {area ? 'Membros' : 'Gerenciar usuários'}{!outside && tab === 'users' && <span className="area-count">{people.length}</span>}
      </PageTitle>
      {groupsTab && (
        <div className="settings-tabs">
          {([['users', area ? 'Membros' : 'Usuários'], ['groups', 'Grupos']] as const).map(([key, label]) => (
            <button key={key} className={tab === key ? 'settings-tab settings-tab-active' : 'settings-tab'} onClick={() => setTab(key)}>{label}</button>
          ))}
        </div>
      )}
      {tab === 'groups' ? <Groups area={area} areas={open} link={!!area && can(access, 'area.participantes', area.id)} permissions={edit} access={access} onSaved={onSaved} /> : (
      <div className="settings-section">
        <div className="toolbar">
          <div className="flex-row gap-sm people-filters">
            <input className="input" type="search" placeholder="Filtrar por nome ou e-mail..." aria-label="Filtrar pessoas"
              value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1) }} />
            {/* Em Membros a área já vem do menu lateral */}
            {!area && (
              <select className="input" aria-label="Área" value="" onChange={(e) => onArea(Number(e.target.value) || undefined)}>
                {everyone && <option value="">Todas as áreas</option>}
                {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            )}
          </div>
          {canAdd && (
            <button className="btn btn-primary" onClick={() => { setError(''); setAdding(true) }}>
              <Icon name="person_add" size={18} />Adicionar pessoa
            </button>
          )}
        </div>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {outside && <p className="muted">Você não participa desta área. Use Adicionar pessoa e escolha o seu nome para entrar.</p>}
        <PeopleTable people={shown.slice((current - 1) * pageSize, current * pageSize)} me={me.id} details={manage} actions={actions} />
        {!outside && shown.length === 0 && <p className="muted">Ninguém encontrado.</p>}
        {shown.length > 10 && (
          <TablePagination total={shown.length} page={current} pageSize={pageSize} onPageChange={setPage}
            onPageSizeChange={(size) => { setPageSize(size); storePageSize(size); setPage(1) }} />
        )}
      </div>
      )}
      {removing && (
        <ConfirmDialog title={removing.id === me.id ? 'Sair da área' : 'Remover da área'} confirmLabel={removing.id === me.id ? 'Sair' : 'Remover'}
          onConfirm={() => void remove(removing)} onCancel={() => setRemoving(undefined)}
          message={removing.id === me.id ? `Você deixa de ver a área "${area?.name}". Para voltar, alguém precisa incluir você de novo.`
            : removing.via_groups?.length ? `${removing.name} deixa de ser membro direto, mas continua vendo a área "${area?.name}" pelo grupo ${removing.via_groups.join(', ')}.`
            : `${removing.name} deixa de ver a área "${area?.name}".`} />
      )}
      {disabling && (
        <ConfirmDialog title="Desativar conta" confirmLabel="Desativar"
          onConfirm={() => { setActive(disabling, false); setDisabling(undefined) }} onCancel={() => setDisabling(undefined)}
          message={`${disabling.name} sai do sistema agora e não consegue mais entrar. Nada é apagado, e dá para reativar depois.`} />
      )}
      {areasOf && (
        <PersonAreas person={areasOf} onClose={() => setAreasOf(undefined)} onChange={async () => { await onSaved(); await load() }} />
      )}
      {permissionsOf && (
        <PermissionsModal kind="user" id={permissionsOf.id} name={permissionsOf.name} detail={permissionsOf.email} area={area} access={access}
          onClose={() => setPermissionsOf(undefined)} onSaved={onSaved} />
      )}
      {adding && (
        <AddPerson areas={open} areaId={area && !area.public ? area.id : undefined} allAreas={areas} canGroup={editAll} manage={manage}
          onClose={() => setAdding(false)} onChange={async () => { await onSaved(); await load() }} />
      )}
    </div>
  )
}
