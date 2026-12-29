import { useEffect, useState, type FormEvent } from 'react'
import { api, type Person, type User, type Workspace } from '../api.ts'
import { useToast } from '../toast.ts'
import AreaIcon from './AreaIcon.tsx'
import ConfirmDialog from './ConfirmDialog.tsx'
import Icon from './Icon.tsx'
import IconPicker, { DEFAULT_COLOR } from './IconPicker.tsx'
import Modal from './Modal.tsx'
import PeoplePicker from './PeoplePicker.tsx'

type Props = {
  /** Sem area, a janela cria uma; com area, cuida de quem participa dela */
  area?: Workspace
  onClose: () => void
  onChange: (saved?: Workspace) => unknown
}

export default function AreaModal({ area, onClose, onChange }: Props) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [color, setColor] = useState(DEFAULT_COLOR)
  const [symbol, setSymbol] = useState('')
  const [picking, setPicking] = useState(false)
  const [me, setMe] = useState<number>()
  const [leaving, setLeaving] = useState(false)
  const [people, setPeople] = useState<Person[]>([])
  const [members, setMembers] = useState<number[]>([])
  const [outside, setOutside] = useState(false)
  const [error, setError] = useState('')

  const fail = (e: unknown) => setError((e as Error).message)

  async function loadMembers(id: number) {
    try {
      setMembers((await api<User[]>(`/workspaces/${id}/members`)).map((u) => u.id))
      setOutside(false)
    } catch {
      setOutside(true)
    }
  }

  // A janela fica presa a area em que foi aberta, mesmo que a selecionada no menu mude
  const areaId = area?.id
  useEffect(() => {
    // Quem cria ja entra na area, entao nao aparece na lista de convite
    Promise.all([api<Person[]>('/users/names'), api<User>('/auth/me')])
      .then(([all, user]) => {
        setMe(user.id)
        setPeople(area ? all : all.filter((p) => p.id !== user.id))
      })
      .catch(() => setPeople([]))
    if (areaId !== undefined) loadMembers(areaId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaId])

  async function create(event: FormEvent) {
    event.preventDefault()
    setError('')
    try {
      const saved = await api<Workspace>('/workspaces', 'POST', { name, description, color, symbol, member_ids: members })
      await onChange(saved)
      toast('Área criada.')
      onClose()
    } catch (e) {
      fail(e)
    }
  }

  async function include(ids: number[]) {
    if (!area) return setMembers((now) => [...now, ...ids])
    await updateMembers(ids.map((user_id) => () => api(`/workspaces/${area.id}/members`, 'POST', { user_id })))
  }

  async function exclude(userId: number) {
    if (!area) return setMembers((now) => now.filter((id) => id !== userId))
    await updateMembers([() => api(`/workspaces/${area.id}/members/${userId}`, 'DELETE')])
  }

  // Numa area que ja existe, cada inclusao ou retirada vale na hora
  async function updateMembers(calls: (() => Promise<unknown>)[]) {
    setError('')
    try {
      for (const call of calls) await call()
      await loadMembers(area!.id)
      await onChange()
    } catch (e) {
      fail(e)
    }
  }

  async function leave() {
    setLeaving(false)
    try {
      await api(`/workspaces/${area!.id}/members/${me}`, 'DELETE')
      await onChange()
      toast('Você saiu da área.')
      onClose()
    } catch (e) {
      fail(e)
    }
  }

  if (leaving) {
    return (
      <ConfirmDialog title="Sair da área" confirmLabel="Sair" onConfirm={() => void leave()} onCancel={() => setLeaving(false)}
        message={`Você deixa de ver a área "${area!.name}". Para voltar, alguém precisa incluir você de novo.`} />
    )
  }

  return (
    <Modal title={area ? 'Membros da área' : 'Criar área de trabalho'} onClose={onClose}>
      {area?.public ? (
        <p className="settings-section-desc">Esta área é pública: todos os usuários do task já têm acesso. Para escolher quem entra, torne-a privada em Configurações.</p>
      ) : area ? (
        <>
          {outside && <p className="muted">Você não participa desta área. Adicione o seu nome para entrar.</p>}
          <PeoplePicker people={people} chosen={members} onAdd={(ids) => void include(ids)}
            onRemove={(id) => (id === me ? setLeaving(true) : void exclude(id))} rows={{ me }} />
          {error && <p className="auth-error" role="alert">{error}</p>}
        </>
      ) : (
        <>
          <p className="settings-section-desc">Um espaço para uma equipe: só quem participa vê os projetos e tarefas.</p>
          <form className="auth-form" onSubmit={create}>
            <div className="area-heading">
              <button type="button" className="area-icon-button" aria-label="Escolher ícone e cor" title="Escolher ícone e cor"
                aria-expanded={picking} onClick={() => setPicking(!picking)}>
                <AreaIcon area={{ name, color, symbol }} />
                <span className="area-icon-edit" aria-hidden="true"><Icon name="edit" size={13} /></span>
              </button>
              <label className="field">Nome
                <input className="input" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)}
                  placeholder="Marketing, Financeiro, Projeto X" autoFocus />
              </label>
            </div>
            {picking && <IconPicker name={name} color={color} symbol={symbol} onColor={setColor} onSymbol={setSymbol} onClose={() => setPicking(false)} />}
            <label className="field">Descrição (opcional)
              <textarea className="input" rows={2} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)}
                placeholder="Para que serve esta área" />
            </label>
            {people.length > 0 && (
              <div className="field">Convidar pessoas (opcional)
                <PeoplePicker people={people} chosen={members} onAdd={(ids) => void include(ids)} onRemove={(id) => void exclude(id)} />
              </div>
            )}
            {error && <p className="auth-error" role="alert">{error}</p>}
            <div className="form-actions">
              <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
              <button className="btn btn-primary">Criar área</button>
            </div>
          </form>
        </>
      )}
    </Modal>
  )
}
