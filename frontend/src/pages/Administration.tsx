import { useState } from 'react'
import { api } from '../api.ts'
import { DEFAULT, loadAppearance, useAppearance, type Appearance } from '../branding.ts'
import { ColorField, HEX_COLOR_PATTERN, normalizeHex, PRESET_PALETTES } from '../components/brand.tsx'
import { GoogleModal, RegistrationModal } from '../components/AuthModals.tsx'
import EmailTab from './EmailTab.tsx'
import { LoginScreenModal, TextScreenModal } from '../components/BrandScreens.tsx'
import ConfirmDialog from '../components/ConfirmDialog.tsx'
import Icon from '../components/Icon.tsx'
import ImageUploadField from '../components/ImageUploadField.tsx'
import Modal from '../components/Modal.tsx'
import PageTitle from '../components/PageTitle.tsx'
import SettingsEditModal from '../components/SettingsEditModal.tsx'
import { Field, ToggleField } from '../components/SettingsFields.tsx'
import SettingsRowList from '../components/SettingsRowList.tsx'
import WorkTimeModal from '../components/WorkTimeModal.tsx'
import { SCREENS, type ScreenId } from '../screens.ts'
import { useToast } from '../toast.ts'
import { getUtcOffsetLabel } from '../utils/datetime.ts'
import { listTimezones } from '../utils/timezones.ts'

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

type ModalProps = { brand: Appearance; onClose: () => void }

/** Grava pela janela de edicao; o erro aparece dentro dela e o que foi digitado continua. */
function useModalSave(onClose: () => void) {
  const toast = useToast()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function save(body: Partial<Appearance>) {
    setError(null)
    setSaving(true)
    try {
      await api('/appearance', 'PUT', body)
      await loadAppearance()
      toast('Configurações salvas.')
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  return { save, saving, error }
}

/** Nome do site, endereco, e-mail de suporte e fuso horario */
function AppModal({ brand, onClose, portal }: ModalProps & { portal?: string | null }) {
  const saved = {
    company_name: brand.company_name, site_url: brand.site_url ?? '',
    support_email: brand.support_email ?? '', timezone: brand.timezone,
  }
  const [form, setForm] = useState(saved)
  const { save, saving, error } = useModalSave(onClose)
  const set = (field: keyof typeof saved, value: string) => setForm((f) => ({ ...f, [field]: value }))
  const dirty = (Object.keys(saved) as (keyof typeof saved)[]).some((k) => form[k] !== saved[k])

  return (
    <SettingsEditModal title={portal ? 'Endereço e suporte' : 'Dados do aplicativo'} description="Informações gerais desta instância do sistema." wide
      dirty={dirty} saving={saving} error={error} canSave={form.company_name.trim() !== ''} onSave={() => void save(form)} onClose={onClose}>
      <div className="settings-grid settings-grid-two">
        {!portal && <Field id="general-company-name" label="Nome do site" hint="Usado nesta instância. Aparece no menu superior e na tela de login.">
          <input id="general-company-name" className="input" maxLength={60} value={form.company_name}
            aria-describedby="general-company-name-hint" onChange={(e) => set('company_name', e.target.value)} />
        </Field>}
        <Field id="general-site-url" label="URL do site"
          hint="Usada como referência em links gerados pelo sistema, como os dos e-mails. Só mude se souber o que está fazendo.">
          <input id="general-site-url" className="input" value={form.site_url} placeholder="https://tarefas.minhaempresa.com"
            aria-describedby="general-site-url-hint" onChange={(e) => set('site_url', e.target.value)} />
        </Field>
        <Field id="general-support-email" label="E-mail de suporte" hint="Para onde os usuários devem ir se encontrarem um problema.">
          <input id="general-support-email" className="input" type="email" value={form.support_email} placeholder="suporte@minhaempresa.com"
            aria-describedby="general-support-email-hint" onChange={(e) => set('support_email', e.target.value)} />
        </Field>
        {!portal && <Field id="general-timezone" label="Fuso horário"
          hint={`Usado para exibir horários em todo o sistema, incluindo a Auditoria. Atual: ${getUtcOffsetLabel(form.timezone)}.`}>
          <select id="general-timezone" className="input" value={form.timezone} aria-describedby="general-timezone-hint"
            onChange={(e) => set('timezone', e.target.value)}>
            {listTimezones(form.timezone).map((o) => <option key={o.tz} value={o.tz}>({o.offsetLabel}) {o.label}</option>)}
          </select>
        </Field>}
      </div>
    </SettingsEditModal>
  )
}

/** Ligar pede confirmacao: com o site ainda sem certificado, o sistema pode ficar fora do ar. */
function HttpsModal({ brand, onClose }: ModalProps) {
  const [force, setForce] = useState(brand.force_https)
  const [confirming, setConfirming] = useState(false)
  const { save, saving, error } = useModalSave(onClose)

  return (
    <>
      <SettingsEditModal title="Acesso seguro (HTTPS)" description="Leva quem abrir o sistema por http para https."
        dirty={force !== brand.force_https} saving={saving} error={error} onClose={onClose}
        onSave={() => (force ? setConfirming(true) : void save({ force_https: false }))}>
        <ToggleField id="general-force-https" label="Redirecionar para HTTPS" checked={force} onChange={setForce}
          hint="Só funciona quando o site está acessível por um domínio real (não afeta localhost)." />
      </SettingsEditModal>
      {confirming && (
        <ConfirmDialog title="Ligar o redirecionamento para HTTPS?" confirmLabel="Ligar e salvar"
          message="Depois de salvar, quem abrir o sistema por http será levado para https. Se o domínio ainda não tiver certificado, o acesso pode ficar fora do ar. Confirme só se você já consegue abrir o site por https."
          onConfirm={() => { setConfirming(false); void save({ force_https: true }) }} onCancel={() => setConfirming(false)} />
      )}
    </>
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

export default function Administration({ isAdmin, portal }: { isAdmin: boolean; portal?: string | null }) {
  const brand = useAppearance()
  const [tab, setTab] = useState<'general' | 'brand' | 'auth' | 'email'>('general')
  const [editing, setEditing] = useState<'app' | 'https' | 'time' | 'identity' | 'login' | 'registration' | 'google' | ScreenId>()
  const custom = Boolean(brand.logo_url || brand.favicon_url || brand.primary_color !== DEFAULT.primary_color
    || brand.secondary_color !== DEFAULT.secondary_color)

  const brandRow = (key: 'login' | ScreenId, label: string, description: string, changed: boolean) => (
    { key, label, description, status: changed ? 'Personalizado' : 'Padrão', highlight: changed, onEdit: () => setEditing(key) })

  return (
    <div className="settings-page">
      <div className="settings-header">
        <PageTitle icon="admin_panel_settings">Administração</PageTitle>
        <p>{portal ? <>Marca, login e fuso horário são os do BIHoster. <a href={`${portal}/settings`}>Abrir a Administração do portal</a></>
          : 'Gerencie a marca, o e-mail, o login e as demais configurações do sistema.'}</p>
      </div>
      <div className="settings-tabs" role="tablist">
        {([['general', 'Geral', 'settings'], ...(portal ? [] : [['brand', 'Marca', 'palette']] as const),
          ...(isAdmin && !portal ? [['auth', 'Autenticação', 'lock']] as const : []), ...(isAdmin ? [['email', 'E-mail', 'mail']] as const : [])] as const).map(([key, label, icon]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={`settings-tab ${tab === key ? 'settings-tab-active' : ''}`}
            onClick={() => setTab(key)}><Icon name={icon} size={18} />{label}</button>
        ))}
      </div>
      {/* A aba de e-mail ja traz os proprios quadros */}
      <div className={tab === 'email' ? undefined : 'settings-section'}>
        {tab === 'general' ? (
          <>
            <h2 className="settings-section-title">Configuração do aplicativo</h2>
            <p className="settings-section-desc">Informações gerais desta instância do sistema.</p>
            <SettingsRowList rows={[
              { key: 'app', label: portal ? 'Endereço e suporte' : 'Dados do aplicativo',
                description: portal ? 'Endereço deste serviço, usado nos e-mails, e e-mail de suporte.' : 'Nome do site, endereço, e-mail de suporte e fuso horário.',
                summary: portal ? brand.site_url ?? undefined : `${brand.company_name} · ${getUtcOffsetLabel(brand.timezone)}`,
                status: brand.site_url ? 'Com endereço' : 'Sem endereço', highlight: Boolean(brand.site_url), onEdit: () => setEditing('app') },
              ...(isAdmin ? [{ key: 'time', label: 'Tempo de trabalho', description: 'O expediente em que o tempo das tarefas conta.', onEdit: () => setEditing('time') }] : []),
              ...(portal ? [] : [{ key: 'https', label: 'Acesso seguro (HTTPS)', description: 'Leva quem abrir o sistema por http para https.',
                status: brand.force_https ? 'Ligado' : 'Desligado', highlight: brand.force_https, onEdit: () => setEditing('https') }]),
            ]} />
          </>
        ) : tab === 'email' ? (
          <EmailTab />
        ) : tab === 'auth' ? (
          <>
            <h2 className="settings-section-title">Autenticação</h2>
            <p className="settings-section-desc">Como as pessoas criam conta e entram no sistema. Abra uma parte para ajustar e salvar.</p>
            <SettingsRowList rows={[
              { key: 'registration', label: 'Criação de conta', description: 'Se novas pessoas podem se cadastrar sozinhas pela tela de login.',
                status: brand.allow_registration ? 'Permitida' : 'Bloqueada', highlight: brand.allow_registration, onEdit: () => setEditing('registration') },
              { key: 'google', label: 'Login com Google', description: 'Entrar com uma conta Google, com a lista de domínios aceitos.',
                summary: brand.google_enabled ? (brand.google_domains ? `Domínios: ${brand.google_domains}` : 'Qualquer conta Google') : undefined,
                status: brand.google_enabled ? 'Ligado' : 'Desligado', highlight: brand.google_enabled, onEdit: () => setEditing('google') },
            ]} />
          </>
        ) : (
          <>
            <h2 className="settings-section-title">Marca e telas do sistema</h2>
            <p className="settings-section-desc">As cores, os logos e os textos das telas que a pessoa vê.</p>
            <SettingsRowList rows={[{ key: 'identity', label: 'Cores e logos', description: 'As cores do sistema, o logo e o favicon. Valem no menu e na tela de login.',
              status: custom ? 'Personalizado' : 'Padrão', highlight: custom, onEdit: () => setEditing('identity') },
              brandRow('login', 'Tela de login', 'O layout do formulário de entrada e a imagem do painel, quando o layout é dividido.',
                brand.login_layout === 'split' || Boolean(brand.login_image_url)),
              ...SCREENS.map((s) => brandRow(s.id, s.label, s.description, Object.keys(brand.texts).some((k) => k.startsWith(`${s.id}_`)))),
            ]} />
          </>
        )}
      </div>
      {editing === 'app' && <AppModal brand={brand} portal={portal} onClose={() => setEditing(undefined)} />}
      {editing === 'time' && <WorkTimeModal onClose={() => setEditing(undefined)} />}
      {editing === 'https' && <HttpsModal brand={brand} onClose={() => setEditing(undefined)} />}
      {editing === 'identity' && <IdentityForm brand={brand} onClose={() => setEditing(undefined)} />}
      {editing === 'registration' && <RegistrationModal brand={brand} onClose={() => setEditing(undefined)} />}
      {editing === 'google' && <GoogleModal brand={brand} onClose={() => setEditing(undefined)} />}
      {editing === 'login' && <LoginScreenModal brand={brand} onClose={() => setEditing(undefined)} />}
      {SCREENS.map((s) => editing === s.id && <TextScreenModal key={s.id} brand={brand} id={s.id} onClose={() => setEditing(undefined)} />)}
    </div>
  )
}
