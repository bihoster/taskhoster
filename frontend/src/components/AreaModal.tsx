import { useEffect, useState, type FormEvent } from 'react'
import { can } from '../access.ts'
import { api, type Access, type Person, type User, type Workspace } from '../api.ts'
import { useToast } from '../toast.ts'
import AreaIcon from './AreaIcon.tsx'
import ConfirmDialog from './ConfirmDialog.tsx'
import Icon from './Icon.tsx'
import IconPicker, { DEFAULT_COLOR } from './IconPicker.tsx'
import Modal from './Modal.tsx'
import PeoplePicker from './PeoplePicker.tsx'

type Props = {
  /** Sem area, a janela cria uma */
  area?: Workspace
  initialTab?: 'general' | 'people'
  access: Access
  onClose: () => void
  onChange: (saved?: Workspace) => unknown
}

export default function AreaModal({ area: initial, initialTab = 'general', access, onClose, onChange }: Props) {
  const toast = useToast()
  const [area, setArea] = useState(initial)
  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [color, setColor] = useState(initial?.color ?? DEFAULT_COLOR)
  const [symbol, setSymbol] = useState(initial?.symbol ?? '')
  const [picking, setPicking] = useState(false)
  const [tab, setTab] = useState<'general' | 'people'>(initialTab)
  const [me, setMe] = useState<number>()
  const [leaving, setLeaving] = useState(false)
  const [people, setPeople] = useState<Person[]>([])
  const [members, setMembers] = useState<number[]>([])
  const [outside, setOutside] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [error, setError] = useState('')

  const configure = !area || can(access, 'area.configurar', area.id)
  const manage = !!area && can(access, 'area.participantes', area.id)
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
        setPeople(initial ? all : all.filter((p) => p.id !== user.id))
      })
      .catch(() => setPeople([]))
    if (initial && areaId !== undefined) loadMembers(areaId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaId])

  async function save(event: FormEvent) {
    event.preventDefault()
    setError('')
    try {
      const body = { name, description, color, symbol }
      const saved = area
        ? await api<Workspace>(`/workspaces/${area.id}`, 'PATCH', body)
        : await api<Workspace>('/workspaces', 'POST', { ...body, member_ids: members })
      await onChange(saved)
      toast(area ? 'Área atualizada.' : 'Área criada.')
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

  async function changeIcon(file?: File) {
    setError('')
    try {
      const body = new FormData()
      if (file) body.append('file', file)
      const saved = await api<Workspace>(`/workspaces/${area!.id}/icon`, file ? 'POST' : 'DELETE', file ? body : undefined)
      setArea(saved)
      if (file) setSymbol('')
      await onChange()
    } catch (e) {
      fail(e)
    }
  }

  async function archive() {
    try {
      await api(`/workspaces/${area!.id}/archive`, 'POST')
      await onChange()
      toast('Área arquivada.')
      onClose()
    } catch (e) {
      setArchiving(false)
      fail(e)
    }
  }

  if (archiving) {
    return (
      <ConfirmDialog title="Arquivar área" confirmLabel="Arquivar" onConfirm={() => void archive()} onCancel={() => setArchiving(false)}
        message={`A área "${area!.name}" some para todos, com os projetos dela. Nada é apagado, e dá para restaurar em Áreas de trabalho.`} />
    )
  }

  if (leaving) {
    return (
      <ConfirmDialog title="Sair da área" confirmLabel="Sair" onConfirm={() => void leave()} onCancel={() => setLeaving(false)}
        message={`Você deixa de ver a área "${area!.name}". Para voltar, alguém precisa incluir você de novo.`} />
    )
  }

  const showPeople = manage && (tab === 'people' || !configure)

  return (
    <Modal title={initial ? 'Configurações da área' : 'Criar área de trabalho'} onClose={onClose}>
      {!initial && <p className="settings-section-desc">Um espaço para uma equipe: só quem participa vê os projetos e tarefas.</p>}
      {configure && manage && (
        <div className="settings-tabs" role="tablist">
          {([['general', 'Geral', 'settings'], ['people', 'Participantes', 'group']] as const).map(([id, label, icon]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'settings-tab settings-tab-active' : 'settings-tab'}
              onClick={() => { setError(''); setTab(id) }}><Icon name={icon} size={18} />{label}</button>
          ))}
        </div>
      )}
      {showPeople ? (
        <>
          {outside && <p className="muted">Você não participa desta área. Adicione o seu nome para entrar.</p>}
          <PeoplePicker people={people} chosen={members} onAdd={(ids) => void include(ids)}
            onRemove={(id) => (id === me ? setLeaving(true) : void exclude(id))} rows={{ me }} />
          {error && <p className="auth-error" role="alert">{error}</p>}
        </>
      ) : configure && (
        <>
          <form className="auth-form" onSubmit={save}>
            <div className="area-heading">
              <button type="button" className="area-icon-button" aria-label="Escolher ícone e cor" title="Escolher ícone e cor"
                aria-expanded={picking} onClick={() => setPicking(!picking)}>
                <AreaIcon area={{ name, color, symbol, icon_url: symbol ? null : area?.icon_url }} />
                <span className="area-icon-edit" aria-hidden="true"><Icon name="edit" size={13} /></span>
              </button>
              <label className="field">Nome
                <input className="input" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)}
                  placeholder="Marketing, Financeiro, Projeto X" autoFocus />
              </label>
            </div>
            {picking && (
              <IconPicker name={name} color={color} symbol={symbol} onColor={setColor} onSymbol={setSymbol} onClose={() => setPicking(false)}
                image={area ? { present: !!area.icon_url && !symbol, onUpload: (file) => void changeIcon(file), onRemove: () => void changeIcon() } : undefined} />
            )}
            <label className="field">Descrição (opcional)
              <textarea className="input" rows={2} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)}
                placeholder="Para que serve esta área" />
            </label>
            {!area && people.length > 0 && (
              <div className="field">Convidar pessoas (opcional)
                <PeoplePicker people={people} chosen={members} onAdd={(ids) => void include(ids)} onRemove={(id) => void exclude(id)} />
              </div>
            )}
            {error && <p className="auth-error" role="alert">{error}</p>}
            <div className="form-actions">
              <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
              <button className="btn btn-primary">{area ? 'Salvar' : 'Criar área'}</button>
            </div>
          </form>
          {area && (
            <div className="area-danger">
              <span><strong>Arquivar esta área</strong><span className="muted">Some para todos. Nada é apagado e dá para restaurar.</span></span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setArchiving(true)}>Arquivar área</button>
            </div>
          )}
        </>
      )}
    </Modal>
  )
}
