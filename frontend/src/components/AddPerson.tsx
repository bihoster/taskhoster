import { useEffect, useState, type FormEvent } from 'react'
import { api, type Person, type User, type Workspace } from '../api.ts'
import { useToast } from '../toast.ts'
import Modal from './Modal.tsx'
import PeoplePicker from './PeoplePicker.tsx'

type Props = {
  /** Áreas, não públicas, em que quem está mexendo pode incluir pessoas */
  areas: Workspace[]
  /** Área que já vem escolhida */
  areaId?: number
  /** Pode criar conta */
  manage: boolean
  onClose: () => void; onChange: () => unknown
}

/** Uma janela só para os dois casos: quem já tem conta entra na área; quem não tem ganha a conta e já entra */
export default function AddPerson({ areas, areaId, manage, onClose, onChange }: Props) {
  const toast = useToast()
  const [chosen, setChosen] = useState(areaId)
  const [people, setPeople] = useState<Person[]>([])
  const [members, setMembers] = useState<number[]>()
  const [error, setError] = useState('')

  const fail = (e: unknown) => setError((e as Error).message)
  const loadMembers = (id: number) => api<User[]>(`/workspaces/${id}/members`)
    .then((list) => setMembers(list.filter((u) => u.invited !== false).map((u) => u.id)))
    // Quem não participa da área não vê a lista; o servidor ignora inclusão repetida
    .catch(() => setMembers([]))

  useEffect(() => { api<Person[]>('/users/names').then(setPeople).catch(fail) }, [])
  useEffect(() => {
    setMembers(undefined)
    if (chosen !== undefined) loadMembers(chosen)
  }, [chosen])

  const include = (userId: number) => api(`/workspaces/${chosen}/members`, 'POST', { user_id: userId })

  async function add(ids: number[]) {
    setError('')
    try {
      for (const id of ids) await include(id)
      await loadMembers(chosen!)
      await onChange()
      toast('Incluído na área.')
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
        if (chosen !== undefined) await include(created.id)
      } catch (e) {
        await onChange()
        setError(`A conta foi criada, mas não entrou na área: ${(e as Error).message}`)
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
        {areas.length > 0 && (
          <label className="field">Área
            <select className="input" value={chosen ?? ''} onChange={(e) => setChosen(Number(e.target.value) || undefined)}>
              {manage && <option value="">Nenhuma, só criar a conta</option>}
              {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
        )}
        {chosen !== undefined && members && (
          <div className="field">Quem já tem conta
            <PeoplePicker people={people.filter((p) => !members.includes(p.id))} chosen={[]} onAdd={(ids) => void add(ids)} onRemove={() => undefined} />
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
