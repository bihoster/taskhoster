import { useState, type FormEvent } from 'react'
import { api, type Workspace } from '../api.ts'
import AreaIcon from '../components/AreaIcon.tsx'
import ConfirmDialog from '../components/ConfirmDialog.tsx'
import Icon from '../components/Icon.tsx'
import IconPicker, { DEFAULT_COLOR } from '../components/IconPicker.tsx'
import PageTitle from '../components/PageTitle.tsx'
import { useToast } from '../toast.ts'

type Props = { area: Workspace; onChange: () => unknown; onArchived: () => void }

export default function AreaSettings({ area, onChange, onArchived }: Props) {
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(area.name)
  const [description, setDescription] = useState(area.description ?? '')
  const [picking, setPicking] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [error, setError] = useState('')

  async function run(action: () => Promise<unknown>) {
    setError('')
    try {
      await action()
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    }
  }

  function edit() {
    setName(area.name)
    setDescription(area.description ?? '')
    setEditing(true)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    const saved = await run(async () => {
      await api(`/workspaces/${area.id}`, 'PATCH', { name, description })
      await onChange()
    })
    if (saved) {
      setEditing(false)
      toast('Área atualizada.')
    }
  }

  // Cor, icone e imagem valem na hora, sem botao de salvar
  const change = (body: { color?: string; symbol?: string }) => run(async () => {
    await api(`/workspaces/${area.id}`, 'PATCH', body)
    // A inicial do nome so aparece sem imagem; um icone pronto o servidor ja troca sozinho
    if (body.symbol === '' && area.icon_url) await api(`/workspaces/${area.id}/icon`, 'DELETE')
    await onChange()
  })

  const changeImage = (file?: File) => run(async () => {
    const body = new FormData()
    if (file) body.append('file', file)
    await api(`/workspaces/${area.id}/icon`, file ? 'POST' : 'DELETE', file ? body : undefined)
    if (file) setPicking(false)
    await onChange()
  })

  async function switchVisibility() {
    setSwitching(false)
    const done = await run(async () => {
      await api(`/workspaces/${area.id}`, 'PATCH', { public: !area.public })
      await onChange()
    })
    if (done) toast(area.public ? 'A área agora é privada.' : 'A área agora é pública.')
  }

  async function archive() {
    setArchiving(false)
    if (await run(() => api(`/workspaces/${area.id}/archive`, 'POST'))) {
      await onChange()
      toast('Área arquivada.')
      onArchived()
    }
  }

  return (
    <div className="area-page">
      <PageTitle icon="settings">Configurações da área</PageTitle>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="area-hero">
        <button type="button" className="area-icon-button" aria-label="Trocar ícone, cor ou imagem" title="Trocar ícone, cor ou imagem"
          aria-expanded={picking} onClick={() => setPicking(!picking)}>
          <AreaIcon area={area} />
          <span className="area-icon-edit" aria-hidden="true"><Icon name="edit" size={13} /></span>
        </button>
        {editing ? (
          <form className="auth-form area-form" onSubmit={save}>
            <label className="field">Nome
              <input className="input" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </label>
            <label className="field">Descrição (opcional)
              <textarea className="input" rows={3} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Para que serve esta área" />
            </label>
            <div className="form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>Cancelar</button>
              <button className="btn btn-primary">Salvar</button>
            </div>
          </form>
        ) : (
          <div>
            <h2>{area.name}
              <button type="button" className="btn btn-ghost btn-sm" aria-label="Editar o nome e a descrição" title="Editar nome e descrição" onClick={edit}><Icon name="edit" size={16} /></button>
            </h2>
            <span className="muted area-private"><Icon name={area.public ? 'public' : 'lock'} size={14} />{area.public ? 'Público' : 'Privado'}</span>
            {area.description && <p>{area.description}</p>}
          </div>
        )}
      </div>
      {picking && (
        <div className="area-picker">
          <IconPicker name={area.name} color={area.color ?? DEFAULT_COLOR} symbol={area.icon_url ? '-' : area.symbol ?? ''}
            onColor={(color) => void change({ color })} onSymbol={(symbol) => void change({ symbol })} onClose={() => setPicking(false)}
            image={{ present: !!area.icon_url, onUpload: (file) => void changeImage(file), onRemove: () => void changeImage() }} />
        </div>
      )}
      <section className="area-section">
        <h2 className="settings-section-title">Visibilidade da área</h2>
        <div className="area-visibility">
          <p className="area-private"><Icon name={area.public ? 'public' : 'lock'} size={16} />
            {area.public ? 'Público. Todos os usuários do task veem e usam os projetos e cartões dela.'
              : 'Privado. Só os membros da área veem os projetos e cartões dela.'}
          </p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSwitching(true)}>Alterar</button>
        </div>
      </section>
      <div className="area-danger">
        <span><strong>Arquivar esta área</strong><span className="muted">Some para todos. Nada é apagado e dá para restaurar.</span></span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setArchiving(true)}>Arquivar área</button>
      </div>
      {switching && (
        <ConfirmDialog title={area.public ? 'Tornar privada' : 'Tornar pública'} confirmLabel={area.public ? 'Tornar privada' : 'Tornar pública'}
          onConfirm={() => void switchVisibility()} onCancel={() => setSwitching(false)}
          message={area.public ? `Só os membros convidados continuam vendo a área "${area.name}".`
            : `Todos os usuários do task passam a ver e usar os projetos e cartões da área "${area.name}", inclusive os anexos e comentários.`} />
      )}
      {archiving && (
        <ConfirmDialog title="Arquivar área" confirmLabel="Arquivar" onConfirm={() => void archive()} onCancel={() => setArchiving(false)}
          message={`A área "${area.name}" some para todos, com os projetos dela. Nada é apagado, e dá para restaurar em Áreas de trabalho.`} />
      )}
    </div>
  )
}
