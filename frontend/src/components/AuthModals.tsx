import { useState } from 'react'
import { api } from '../api.ts'
import { loadAppearance, type Appearance } from '../branding.ts'
import { useToast } from '../toast.ts'
import SettingsEditModal from './SettingsEditModal.tsx'
import { Field, ToggleField } from './SettingsFields.tsx'

type Props = { brand: Appearance; onClose: () => void }

function useSave(onClose: () => void) {
  const toast = useToast()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function save(body: Partial<Appearance>, done: string) {
    setError(null)
    setSaving(true)
    try {
      await api('/appearance', 'PUT', body)
      await loadAppearance()
      toast(done)
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  return { save, saving, error }
}

export function RegistrationModal({ brand, onClose }: Props) {
  const [allow, setAllow] = useState(brand.allow_registration)
  const { save, saving, error } = useSave(onClose)
  return (
    <SettingsEditModal title="Criação de conta" description="Controla se novas pessoas podem se cadastrar sozinhas pela tela de login."
      dirty={allow !== brand.allow_registration} saving={saving} error={error} onClose={onClose}
      onSave={() => void save({ allow_registration: allow }, allow ? 'Criação de conta habilitada.' : 'Criação de conta desabilitada.')}>
      <ToggleField id="auth-allow-registration" label="Permitir criar conta" checked={allow} onChange={setAllow}
        hint='A conta nova não vê nada até alguém incluir a pessoa em uma área. Desabilitado, o link "Criar conta" some da tela de login.' />
    </SettingsEditModal>
  )
}

export function GoogleModal({ brand, onClose }: Props) {
  const saved = { google_enabled: brand.google_enabled, google_client_id: brand.google_client_id ?? '', google_domains: brand.google_domains ?? '' }
  const [form, setForm] = useState(saved)
  const { save, saving, error } = useSave(onClose)
  const dirty = (Object.keys(saved) as (keyof typeof saved)[]).some((k) => form[k] !== saved[k])

  return (
    <SettingsEditModal title="Login com Google" wide dirty={dirty} saving={saving} error={error} onClose={onClose}
      canSave={!form.google_enabled || form.google_client_id.trim() !== ''}
      description="Permite entrar com uma conta Google. A verificação em duas etapas, quando ativada na conta Google da pessoa, é cuidada pelo próprio Google no momento do login."
      onSave={() => void save(form, 'Configurações de login com Google salvas.')}>
      <ToggleField id="auth-google-enabled" label="Habilitar login com Google" checked={form.google_enabled}
        onChange={(google_enabled) => setForm((f) => ({ ...f, google_enabled }))} hint="Com o login desligado, o botão do Google some da tela de login." />
      <Field id="auth-google-client-id" label="Client ID" hint={`Do Google Cloud Console, credenciais OAuth 2.0. Autorize lá a origem ${window.location.origin}.`}>
        <input id="auth-google-client-id" className="input" value={form.google_client_id} aria-describedby="auth-google-client-id-hint"
          placeholder="xxxxxxxx.apps.googleusercontent.com" onChange={(e) => setForm((f) => ({ ...f, google_client_id: e.target.value }))} />
      </Field>
      <Field id="auth-google-domains" label="Domínios permitidos" className="field-spaced"
        hint="Opcional, separados por vírgula: só contas com esses domínios entram. Em branco, qualquer conta Google (com o cadastro desligado, apenas quem já tem usuário).">
        <input id="auth-google-domains" className="input" value={form.google_domains} aria-describedby="auth-google-domains-hint"
          placeholder="empresa.com, empresa.com.br" onChange={(e) => setForm((f) => ({ ...f, google_domains: e.target.value }))} />
      </Field>
    </SettingsEditModal>
  )
}
