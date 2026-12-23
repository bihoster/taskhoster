import { useState, type FormEvent } from 'react'
import { api } from '../api.ts'
import { DEFAULT, loadAppearance, useAppearance, type Appearance } from '../branding.ts'
import { ColorField, HEX_COLOR_PATTERN, normalizeHex, PRESET_PALETTES } from '../components/brand.tsx'
import Icon from '../components/Icon.tsx'
import ImageUploadField from '../components/ImageUploadField.tsx'
import Modal from '../components/Modal.tsx'
import PageTitle from '../components/PageTitle.tsx'
import SettingsRowList from '../components/SettingsRowList.tsx'
import { useToast } from '../toast.ts'

/** Grava, recarrega a marca e avisa. Devolve se deu certo. */
function useSave() {
  const toast = useToast()
  return async (action: () => Promise<unknown>, done: string) => {
    try {
      await action()
      await loadAppearance()
      toast(done)
      return true
    } catch (e) {
      toast((e as Error).message, 'error')
      return false
    }
  }
}

function NameForm({ brand, onClose }: { brand: Appearance; onClose: () => void }) {
  const save = useSave()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const company_name = String(new FormData(event.currentTarget).get('name')).trim()
    if (company_name && (await save(() => api('/appearance', 'PUT', { company_name }), 'Nome salvo.'))) onClose()
  }

  return (
    <Modal title="Dados do aplicativo" onClose={onClose}>
      <form className="auth-form" onSubmit={submit}>
        <label className="field">Nome do site<input className="input" name="name" required maxLength={60} defaultValue={brand.company_name} /></label>
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary">Salvar</button>
        </div>
      </form>
    </Modal>
  )
}

/** As cores valem depois de salvar (a previa ja mostra); o logo e o favicon valem assim que sao enviados. */
function IdentityForm({ brand, onClose }: { brand: Appearance; onClose: () => void }) {
  const save = useSave()
  const [hex, setHex] = useState({ primary: brand.primary_color, secondary: brand.secondary_color })
  const [color, setColor] = useState(hex)
  const valid = HEX_COLOR_PATTERN.test(hex.primary) && HEX_COLOR_PATTERN.test(hex.secondary)
  const dirty = color.primary !== brand.primary_color || color.secondary !== brand.secondary_color

  function choose(which: 'primary' | 'secondary', value: string) {
    setHex((h) => ({ ...h, [which]: value }))
    const normalized = normalizeHex(value)
    if (HEX_COLOR_PATTERN.test(normalized)) setColor((c) => ({ ...c, [which]: normalized }))
  }
  function both(primary: string, secondary: string) {
    setHex({ primary, secondary })
    setColor({ primary, secondary })
  }
  function send(kind: 'logo' | 'favicon', file: File) {
    const form = new FormData()
    form.append('file', file)
    save(() => api(`/appearance/${kind}`, 'POST', form), kind === 'logo' ? 'Logo atualizado.' : 'Favicon atualizado.')
  }

  return (
    <Modal title="Cores e logos" onClose={onClose} wide>
      <p className="settings-section-desc">
        As cores valem no sistema inteiro, inclusive na tela de login, e só depois de salvar. O logo e o favicon valem assim que
        você os envia.
      </p>
      <div className="email-editor">
        <div className="email-editor-form">
          <div className="settings-grid settings-grid-two">
            <ColorField id="brand-primary" label="Cor primária" color={color.primary} hexInput={hex.primary}
              valid={HEX_COLOR_PATTERN.test(hex.primary)} onPick={(v) => choose('primary', v)} onHexChange={(v) => choose('primary', v)} />
            <ColorField id="brand-secondary" label="Cor secundária" color={color.secondary} hexInput={hex.secondary}
              valid={HEX_COLOR_PATTERN.test(hex.secondary)} onPick={(v) => choose('secondary', v)} onHexChange={(v) => choose('secondary', v)} />
          </div>
          <div className="brand-palettes">
            <span className="field-hint">Paletas prontas</span>
            <div className="preset-palette-row">
              {PRESET_PALETTES.map((preset) => (
                <button key={preset.name} type="button" className="preset-palette-swatch" title={preset.name}
                  aria-label={`Aplicar a paleta ${preset.name}`} onClick={() => both(preset.primary, preset.secondary)}>
                  <span style={{ background: preset.primary }} />
                  <span style={{ background: preset.secondary }} />
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => both(DEFAULT.primary_color, DEFAULT.secondary_color)}>
              Restaurar padrão
            </button>
          </div>
          <div className="brand-card-divider">
            <h3 className="brand-preview-title">Logo e favicon</h3>
            <p className="field-hint">O favicon aparece na aba do navegador; o logo, no menu superior e na tela de login.</p>
            <div className="settings-stack">
              <ImageUploadField label="Logo" hint="PNG ou JPG. Fundo transparente funciona melhor." imageUrl={brand.logo_url}
                onUpload={(file) => send('logo', file)}
                onRemove={brand.logo_url ? () => void save(() => api('/appearance/logo', 'DELETE'), 'Logo removido.') : undefined} />
              <ImageUploadField label="Favicon" hint="Imagem quadrada pequena (32x32 ou maior)." imageUrl={brand.favicon_url}
                onUpload={(file) => send('favicon', file)}
                onRemove={brand.favicon_url ? () => void save(() => api('/appearance/favicon', 'DELETE'), 'Favicon removido.') : undefined} />
            </div>
          </div>
        </div>
        <div className="email-editor-preview">
          <aside aria-label="Prévia do sistema">
            <h3 className="brand-preview-title">Prévia do sistema</h3>
            <div className="brand-preview" style={{ '--color-primary': color.primary, '--color-secondary': color.secondary } as React.CSSProperties}>
              <div className="brand-preview-bar">
                <img src={brand.logo_url ?? '/icon.svg'} alt="" />
                <strong>{brand.company_name}</strong>
              </div>
              <div className="brand-preview-body">
                <button type="button" className="btn btn-primary btn-sm" tabIndex={-1}>Botão primário</button>
                <span className="brand-preview-accent">Destaque</span>
              </div>
            </div>
            <p className="field-hint brand-preview-note">Mostra as cores, mesmo as ainda não salvas, e o logo.</p>
          </aside>
        </div>
      </div>
      <div className="modal-actions-sticky">
        <button className="btn btn-primary btn-sm" disabled={!dirty || !valid}
          onClick={async () => {
            const body = { primary_color: color.primary, secondary_color: color.secondary }
            if (await save(() => api('/appearance', 'PUT', body), 'Cores salvas.')) onClose()
          }}>Salvar</button>
        <button className="btn btn-ghost btn-sm" onClick={onClose}>Fechar</button>
        {!valid && <span className="field-hint">Corrija o código da cor para poder salvar.</span>}
      </div>
    </Modal>
  )
}

export default function Administration() {
  const brand = useAppearance()
  const [tab, setTab] = useState<'general' | 'brand'>('general')
  const [editing, setEditing] = useState<'name' | 'identity'>()
  const custom = Boolean(brand.logo_url || brand.favicon_url || brand.primary_color !== DEFAULT.primary_color
    || brand.secondary_color !== DEFAULT.secondary_color)

  return (
    <div className="settings-page">
      <div className="settings-header">
        <PageTitle icon="admin_panel_settings">Administração</PageTitle>
        <p>Gerencie o nome e a marca do sistema.</p>
      </div>
      <div className="settings-tabs" role="tablist">
        {([['general', 'Geral', 'tune'], ['brand', 'Marca', 'palette']] as const).map(([key, label, icon]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={`settings-tab ${tab === key ? 'settings-tab-active' : ''}`}
            onClick={() => setTab(key)}><Icon name={icon} size={18} />{label}</button>
        ))}
      </div>
      <div className="settings-section">
        {tab === 'general' ? (
          <>
            <h2 className="settings-section-title">Configuração do aplicativo</h2>
            <p className="settings-section-desc">Informações gerais desta instância do sistema.</p>
            <SettingsRowList rows={[{ key: 'app', label: 'Dados do aplicativo', description: 'Nome do site.', summary: brand.company_name, onEdit: () => setEditing('name') }]} />
          </>
        ) : (
          <>
            <h2 className="settings-section-title">Marca e telas do sistema</h2>
            <p className="settings-section-desc">As cores e os logos das telas que a pessoa vê.</p>
            <SettingsRowList rows={[{ key: 'identity', label: 'Cores e logos', description: 'As cores do sistema, o logo e o favicon. Valem no menu e na tela de login.',
              status: custom ? 'Personalizado' : 'Padrão', highlight: custom, onEdit: () => setEditing('identity') }]} />
          </>
        )}
      </div>
      {editing === 'name' && <NameForm brand={brand} onClose={() => setEditing(undefined)} />}
      {editing === 'identity' && <IdentityForm brand={brand} onClose={() => setEditing(undefined)} />}
    </div>
  )
}
