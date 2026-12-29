import { useEffect, useState, type FormEvent } from 'react'
import { api, type Group, type Person, type User, type Workspace } from '../api.ts'
import { useToast } from '../toast.ts'
import Modal from './Modal.tsx'
import PeoplePicker from './PeoplePicker.tsx'

type Props = {
  /** Áreas, não públicas, em que quem está mexendo pode incluir pessoas */
  areas: Workspace[]
  /** Área que já vem escolhida */
  areaId?: number
  /** Todas as áreas visíveis, para dizer onde o grupo entra */
  allAreas: Workspace[]
  /** Pode colocar pessoas em grupos */
  canGroup: boolean
  /** Pode criar conta */
  manage: boolean
  onClose: () => void; onChange: () => unknown
}

/** Uma janela só para os dois casos. Com um grupo escolhido, a pessoa recebe o que é dele; a área vira um acesso
 *  direto a mais, que fica mesmo se ela sair do grupo. */
export default function AddPerson({ areas, areaId, allAreas, canGroup, manage, onClose, onChange }: Props) {
  const toast = useToast()
  const [chosen, setChosen] = useState(areaId)
  const [people, setPeople] = useState<Person[]>([])
  const [members, setMembers] = useState<number[]>()
  const [error, setError] = useState('')
  const [groups, setGroups] = useState<Group[]>([])
  const [groupId, setGroupId] = useState<number>()
  const group = groups.find((g) => g.id === groupId)

  const fail = (e: unknown) => setError((e as Error).message)
  const loadMembers = (id: number) => api<User[]>(`/workspaces/${id}/members`)
    .then((list) => setMembers(list.filter((u) => u.invited !== false).map((u) => u.id)))
    // Quem não participa da área não vê a lista; o servidor ignora inclusão repetida
    .catch(() => setMembers([]))

  useEffect(() => { api<Person[]>('/users/names').then(setPeople).catch(fail) }, [])
  const loadGroups = () => api<Group[]>('/groups').then((list) => setGroups(list.filter((g) => !g.is_default))).catch(fail)
  useEffect(() => { if (canGroup) loadGroups() }, [canGroup])
  useEffect(() => {
    setMembers(undefined)
    if (chosen !== undefined) loadMembers(chosen)
  }, [chosen])

  async function include(userId: number) {
    if (group) await api(`/groups/${group.id}/members/${userId}`, 'PUT')
    if (chosen !== undefined) await api(`/workspaces/${chosen}/members`, 'POST', { user_id: userId })
  }

  function chooseGroup(id?: number) {
    setError('')
    setGroupId(id)
    // Com grupo, o acesso vem dele: a área direta só entra se for escolhida
    setChosen(id ? undefined : areaId)
  }

  function entersIn(g: Group) {
    const names = allAreas.filter((a) => g.areas.includes(a.id)).map((a) => a.name)
    return names.length ? `Quem está no grupo entra em: ${names.join(', ')}.` : 'Este grupo ainda não tem área.'
  }

  async function add(ids: number[]) {
    setError('')
    try {
      for (const id of ids) await include(id)
      if (chosen !== undefined) await loadMembers(chosen)
      if (group) await loadGroups()
      await onChange()
      toast(group ? `Incluído no grupo ${group.name}.` : 'Incluído na área.')
    } catch (e) {
      fail(e)
    }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const data = Object.fromEntries(new FormData(event.currentTarget))
    try {
      const created = await api<User>('/users', 'POST', data)
      try {
        await include(created.id)
      } catch (e) {
        await onChange()
        setError(`A conta foi criada, mas o acesso não foi dado: ${(e as Error).message}`)
        return
      }
      await onChange()
      toast('Usuário adicionado.')
      onClose()
    } catch (e) {
      fail(e)
    }
  }

  return (
    <Modal title="Adicionar pessoa" onClose={onClose}>
      <div className="auth-form">
        {groups.length > 0 && (
          <label className="field">Grupo
            <select className="input" value={groupId ?? ''} onChange={(e) => chooseGroup(Number(e.target.value) || undefined)}>
              <option value="">Nenhum</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            {group && <small className="muted">{entersIn(group)}</small>}
          </label>
        )}
        {areas.length > 0 && (
          <label className="field">{group ? 'Acesso direto a uma área, além do grupo' : 'Área'}
            <select className="input" value={chosen ?? ''} onChange={(e) => setChosen(Number(e.target.value) || undefined)}>
              {(manage || group) && <option value="">{group ? 'Nenhuma' : 'Nenhuma, só criar a conta'}</option>}
              {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
        )}
        {(group || (chosen !== undefined && members)) && (
          <div className="field">Quem já tem conta
            <PeoplePicker people={people.filter((p) => (group ? !group.members.includes(p.id) : !members?.includes(p.id)))} chosen={[]} onAdd={(ids) => void add(ids)} onRemove={() => undefined} />
          </div>
        )}
        {manage && (
          <form className="auth-form add-person-new" onSubmit={create}>
            <strong>Quem ainda não tem conta</strong>
            <label className="field">Nome<input className="input" name="name" required minLength={2} /></label>
            <label className="field">E-mail<input className="input" name="email" type="email" required /></label>
            <label className="field">Senha inicial
              <input className="input" name="password" type="password" required minLength={10} autoComplete="new-password" />
            </label>
            <div className="form-actions">
              <button className="btn btn-primary">Criar conta</button>
            </div>
          </form>
        )}
        {error && <p className="auth-error" role="alert">{error}</p>}
      </div>
    </Modal>
  )
}
