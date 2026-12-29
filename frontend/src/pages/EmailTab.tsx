import { useEffect, useState } from 'react'
import { api } from '../api.ts'
import { useToast } from '../toast.ts'
import { loadAppearance } from '../branding.ts'
import type { EmailSettings, EmailTemplate, Security } from '../email.ts'
import EmailTemplateModal from '../components/EmailTemplateModal.tsx'
import ImageUploadField from '../components/ImageUploadField.tsx'
import Modal from '../components/Modal.tsx'
import SettingsEditModal from '../components/SettingsEditModal.tsx'
import SettingsRowList from '../components/SettingsRowList.tsx'

const PORTS: Record<Security, number> = { starttls: 587, ssl: 465, none: 25 }
const SECURITY: Record<Security, string> = {
  starttls: 'STARTTLS (porta 587, o mais comum)',
  ssl: 'SSL/TLS (porta 465)',
  none: 'Nenhuma (só em rede interna, sem usuário e senha)',
}

type ModalProps = { settings: EmailSettings; onSaved: (saved: EmailSettings) => void; onClose: () => void }

function ServerModal({ settings, onSaved, onClose }: ModalProps) {
  const toast = useToast()
  const saved = {
    host: settings.host ?? '', port: String(settings.port), security: settings.security, username: settings.username ?? '',
    from_email: settings.from_email ?? '', from_name: settings.from_name ?? '', allowed_domains: settings.allowed_domains ?? '',
  }
  const [form, setForm] = useState(saved)
  const [password, setPassword] = useState('')
  const [erase, setErase] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dirty = password !== '' || erase || (Object.keys(saved) as (keyof typeof saved)[]).some((k) => form[k] !== saved[k])
  const change = (key: keyof typeof saved) => (event: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: event.target.value }))

  function changeSecurity(security: Security) {
    // So troca a porta se ela ainda for a sugerida para o tipo anterior
    setForm((f) => ({ ...f, security, port: Number(f.port) === PORTS[f.security] ? String(PORTS[security]) : f.port }))
  }

  async function save() {
    setError(null)
    setSaving(true)
    try {
      onSaved(await api<EmailSettings>('/email', 'PUT', {
        ...form, port: Number(form.port) || null, ...(erase ? { password: '' } : password ? { password } : {}),
      }))
      await loadAppearance() // a tela de login passa a oferecer a senha nova
      toast('Configurações de e-mail salvas.')
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <SettingsEditModal title="Servidor de e-mail (SMTP)" wide dirty={dirty} saving={saving} error={error} onClose={onClose} onSave={() => void save()}
      description="Usado para enviar os avisos do sistema por e-mail. A senha é guardada cifrada e nunca é exibida depois de salva.">
      <div className="settings-grid">
        <label className="field">Servidor<input className="input" value={form.host} onChange={change('host')} placeholder="smtp.empresa.com" /></label>
        <label className="field">Porta<input className="input" type="number" min={1} max={65535} value={form.port} onChange={change('port')} /></label>
        <label className="field">Segurança
          <select className="input" value={form.security} onChange={(e) => changeSecurity(e.target.value as Security)}>
            {(Object.keys(SECURITY) as Security[]).map((key) => <option key={key} value={key}>{SECURITY[key]}</option>)}
          </select>
        </label>
        <label className="field">Usuário
          <input className="input" value={form.username} autoComplete="off" onChange={change('username')} placeholder="Em branco se o servidor não exige login" />
        </label>
        <div>
          <label className="field">Senha
            <input className="input" type="password" autoComplete="new-password" value={password} disabled={erase}
              onChange={(e) => setPassword(e.target.value)} placeholder={settings.password_configured && !erase ? 'Já configurada: em branco mantém' : ''} />
          </label>
          {settings.password_configured && (
            <label className="muted">
              <input type="checkbox" checked={erase} onChange={(e) => { setErase(e.target.checked); setPassword('') }} /> Apagar a senha salva
            </label>
          )}
        </div>
      </div>
      <div className="settings-grid field-spaced">
        <label className="field">E-mail de origem
          <input className="input" type="email" value={form.from_email} onChange={change('from_email')} placeholder="avisos@empresa.com" />
        </label>
        <label className="field">Nome do remetente<input className="input" value={form.from_name} onChange={change('from_name')} placeholder="task" /></label>
      </div>
      <label className="field field-spaced">Domínios que podem receber avisos
        <input className="input" value={form.allowed_domains} onChange={change('allowed_domains')} placeholder="empresa.com, empresa.com.br" />
        <span className="field-hint">Opcional, e recomendado: os avisos de tarefa não saem para fora desses domínios. A redefinição de senha não é afetada.</span>
      </label>
    </SettingsEditModal>
  )
}

function TestModal({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const [to, setTo] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  async function send(event: { preventDefault: () => void }) {
    event.preventDefault()
    setError('')
    setSending(true)
    try {
      await api('/email/test', 'POST', { to })
      toast('E-mail de teste enviado.')
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSending(false)
    }
  }

  return (
    <Modal title="E-mail de teste" onClose={onClose}>
      <form className="auth-form" onSubmit={send}>
        <label className="field">Enviar para<input className="input" type="email" required value={to} onChange={(e) => setTo(e.target.value)} /></label>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div><button className="btn btn-primary btn-sm" disabled={sending}>{sending ? 'Enviando...' : 'Enviar'}</button></div>
      </form>
    </Modal>
  )
}

function LogoModal({ settings, onSaved, onClose }: ModalProps) {
  const toast = useToast()

  async function run(method: 'POST' | 'DELETE', body?: FormData) {
    try {
      onSaved(await api<EmailSettings>('/email/logo', method, body))
      toast(method === 'POST' ? 'Logo dos e-mails trocado.' : 'Logo dos e-mails removido.')
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  function upload(file: File) {
    const body = new FormData()
    body.append('file', file)
    void run('POST', body)
  }

  return (
    <Modal title="Logo dos e-mails" onClose={onClose}>
      <ImageUploadField label="Logo" hint="PNG ou JPG, até 5 MB. Sem um logo próprio, os e-mails usam o da marca."
        imageUrl={settings.logo_url} onUpload={upload} onRemove={() => void run('DELETE')} />
    </Modal>
  )
}

export default function EmailTab() {
  const [settings, setSettings] = useState<EmailSettings>()
  const [templates, setTemplates] = useState<EmailTemplate[]>([])
  const [editing, setEditing] = useState<'server' | 'test' | 'logo'>()
  const [template, setTemplate] = useState<EmailTemplate>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    Promise.all([api<EmailSettings>('/email'), api<EmailTemplate[]>('/email/templates')])
      .then(([s, t]) => { setSettings(s); setTemplates(t) })
      .catch(() => setFailed(true))
  }, [])

  if (failed) return <p className="auth-error">Não foi possível carregar as configurações de e-mail.</p>
  if (!settings) return <p className="muted">Carregando...</p>
  const close = () => setEditing(undefined)
  const portal = settings.portal

  return (
    <div className="brand-layout">
      <div className="settings-section">
        <h2 className="settings-section-title">Servidor e envio</h2>
        <p className="settings-section-desc">
          {portal ? 'Os avisos saem pelo e-mail configurado no BIHoster e chegam s\u00f3 a quem tem conta nele.'
            : 'O servidor usado para enviar os avisos do sistema por e-mail. Abra uma parte para ajustar e salvar.'}
        </p>
        <SettingsRowList rows={[
          portal ? { key: 'server', label: 'Servidor de e-mail (SMTP)', description: 'Configurado na Administra\u00e7\u00e3o do BIHoster, para o portal e os servi\u00e7os.',
            status: settings.configured ? 'Configurado' : 'N\u00e3o configurado', highlight: settings.configured,
            actionLabel: 'Abrir', ariaLabel: 'Abrir o e-mail no BIHoster', onEdit: () => window.location.assign(`${portal}/settings?tab=email`) }
          : { key: 'server', label: 'Servidor de e-mail (SMTP)', description: 'O servidor que envia os avisos, o remetente e os domínios que podem receber.',
            summary: settings.configured ? `${settings.host}:${settings.port} · de ${settings.from_email}` : 'Informe o servidor e o e-mail de origem para poder enviar.',
            status: settings.configured ? 'Configurado' : 'Não configurado', highlight: settings.configured, onEdit: () => setEditing('server') },
          { key: 'test', label: 'E-mail de teste', description: 'Manda um e-mail para você conferir se o servidor está funcionando.',
            actionLabel: 'Enviar', ariaLabel: 'Enviar e-mail de teste', onEdit: () => setEditing('test'), disabled: !settings.configured },
          ...(portal ? [] : [{ key: 'logo', label: 'Logo dos e-mails', description: 'O logo do topo dos e-mails. Sem um logo próprio, usa o da marca.',
            status: settings.logo_url ? 'Personalizado' : 'Padrão', highlight: !!settings.logo_url, onEdit: () => setEditing('logo') }]),
        ]} />
      </div>

      <div className="settings-section">
        <h2 className="settings-section-title">E-mails enviados pelo sistema</h2>
        <p className="settings-section-desc">
          Saem em HTML, com o nome, a cor e o logo da marca. A redefinição de senha e o botão dos avisos usam o endereço do site, na aba Geral.
        </p>
        <ul className="email-template-list">
          {templates.map((item) => (
            <li key={item.key} className="email-template-row">
              <div className="email-template-text">
                <span className="email-template-name">{item.label}</span>
                <span className="field-hint">{item.description}</span>
              </div>
              <span className={item.customized ? 'email-template-badge email-template-badge-custom' : 'email-template-badge'}>
                {item.customized ? 'Personalizado' : 'Padrão'}
              </span>
              <button type="button" className="btn btn-secondary btn-sm" aria-label={`Editar ${item.label}`} onClick={() => setTemplate(item)}>Editar</button>
            </li>
          ))}
        </ul>
      </div>

      {editing === 'server' && <ServerModal settings={settings} onSaved={setSettings} onClose={close} />}
      {editing === 'test' && <TestModal onClose={close} />}
      {editing === 'logo' && <LogoModal settings={settings} onSaved={setSettings} onClose={close} />}
      {template && (
        <EmailTemplateModal template={template} canSendTest={settings.configured} onClose={() => setTemplate(undefined)}
          onSaved={(saved) => setTemplates((all) => all.map((item) => (item.key === saved.key ? saved : item)))} />
      )}
    </div>
  )
}
