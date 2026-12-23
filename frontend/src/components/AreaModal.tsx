import { useEffect, useState, type FormEvent } from 'react'
import { can } from '../access.ts'
import { api, type Access, type Person, type User, type Workspace } from '../api.ts'
import { AREA_ICONS } from '../areaIcons.ts'
import { useToast } from '../toast.ts'
import AreaIcon from './AreaIcon.tsx'
import ConfirmDialog from './ConfirmDialog.tsx'
import Icon from './Icon.tsx'
import ImageUploadField from './ImageUploadField.tsx'
import Modal from './Modal.tsx'
import PeoplePicker from './PeoplePicker.tsx'

const COLORS = ['#1e3a6b', '#0b6bcb', '#0f7b6c', '#2e7d32', '#b45309', '#c0392b', '#ad1457', '#6b3fa0']

type Props = {
  /** Sem area, a janela cria uma */
  area?: Workspace
  access: Access
  onClose: () => void
  onChange: (saved?: Workspace) => unknown
}

export default function AreaModal({ area: initial, access, onClose, onChange }: Props) {
  const toast = useToast()
  const [area, setArea] = useState(initial)
  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [color, setColor] = useState(initial?.color ?? COLORS[0])
  const [symbol, setSymbol] = useState(initial?.symbol ?? '')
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
    Promise.all([api<Person[]>('/users/names'), initial ? undefined : api<User>('/auth/me')])
      .then(([all, me]) => setPeople(all.filter((p) => p.id !== me?.id)))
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

  const picker = <PeoplePicker people={people} chosen={members} onAdd={(ids) => void include(ids)} onRemove={(id) => void exclude(id)} />

  return (
    <Modal title={initial ? 'Configurações da área' : 'Criar área de trabalho'} onClose={onClose}>
      {!initial && <p className="settings-section-desc">Um espaço para uma equipe: só quem participa vê os projetos e tarefas.</p>}
      {configure && (
        <form className="auth-form" onSubmit={save}>
          <div className="area-heading">
            <AreaIcon area={{ name, color, symbol, icon_url: symbol ? null : area?.icon_url }} />
            <label className="field">Nome
              <input className="input" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)}
                placeholder="Marketing, Financeiro, Projeto X" autoFocus />
            </label>
          </div>
          <label className="field">Descrição (opcional)
            <textarea className="input" rows={2} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder="Para que serve esta área" />
          </label>
          <div className="field">Ícone
            <div className="area-symbols">
              <button type="button" className="area-symbol" aria-label="Inicial do nome" title="Inicial do nome" aria-pressed={!symbol} onClick={() => setSymbol('')}>
                {name.charAt(0).toUpperCase() || 'A'}
              </button>
              {AREA_ICONS.map(([id, label]) => (
                <button key={id} type="button" className="area-symbol" aria-label={label} title={label} aria-pressed={id === symbol} onClick={() => setSymbol(id)}>
                  <Icon name={id} size={20} />
                </button>
              ))}
            </div>
          </div>
          <div className="field">Cor
            <div className="area-colors">
              {COLORS.map((c) => (
                <button key={c} type="button" className="area-color" style={{ background: c }} aria-label={`Cor ${c}`}
                  aria-pressed={c === color} onClick={() => setColor(c)} />
              ))}
            </div>
          </div>
          {area && (
            <ImageUploadField label="Ou uma imagem sua" hint="Opcional. PNG ou JPG, até 5 MB. A imagem vale no lugar do ícone."
              imageUrl={area.icon_url ?? null} onUpload={(file) => void changeIcon(file)} onRemove={() => void changeIcon()} />
          )}
          {!area && people.length > 0 && <div className="field">Convidar pessoas (opcional){picker}</div>}
          {error && <p className="auth-error" role="alert">{error}</p>}
          <div className="form-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
            <button className="btn btn-primary">{area ? 'Salvar' : 'Criar área'}</button>
          </div>
        </form>
      )}
      {manage && (
        <div className="field field-spaced">Quem participa
          {outside && <p className="muted">Você não participa desta área. Adicione o seu nome para entrar.</p>}
          {picker}
        </div>
      )}
      {!configure && error && <p className="auth-error" role="alert">{error}</p>}
      {area && configure && (
        <div className="field-spaced">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setArchiving(true)}>Arquivar área</button>
        </div>
      )}
    </Modal>
  )
}
