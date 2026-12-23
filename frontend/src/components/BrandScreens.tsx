import { useState, type CSSProperties, type ReactNode } from 'react'
import { api } from '../api.ts'
import { loadAppearance, type Appearance } from '../branding.ts'
import { SCREENS, TEXT_MAX, type ScreenId, type ScreenTexts } from '../screens.ts'
import { useToast } from '../toast.ts'
import AuthLayout from './AuthLayout.tsx'
import ImageUploadField from './ImageUploadField.tsx'
import Modal from './Modal.tsx'
import ScreenView from './ScreenView.tsx'

const SCALE = 0.55

/** Tela em escala, com as cores da marca. */
function Frame({ brand, height, children }: { brand: Appearance; height: number; children: ReactNode }) {
  const style = {
    '--color-primary': brand.primary_color, '--color-secondary': brand.secondary_color,
    width: 720, height, transform: `scale(${SCALE})`, background: 'var(--color-bg)',
  } as CSSProperties
  return (
    <div className="login-preview-frame" style={{ width: 720 * SCALE, height: height * SCALE }} aria-hidden="true">
      <div className="login-preview-stage" style={style}>{children}</div>
    </div>
  )
}

/** O layout vale depois de salvar (a previa ja mostra); a imagem vale assim que e enviada. */
export function LoginScreenModal({ brand, onClose }: { brand: Appearance; onClose: () => void }) {
  const toast = useToast()
  const [layout, setLayout] = useState(brand.login_layout)

  async function run(action: () => Promise<unknown>, done: string) {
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
  function send(file: File) {
    const form = new FormData()
    form.append('file', file)
    run(() => api('/appearance/login-image', 'POST', form), 'Imagem de login atualizada.')
  }

  return (
    <Modal title="Tela de login" onClose={onClose} wide>
      <p className="settings-section-desc">
        Escolha como o formulário de login aparece. O layout vale depois de salvar; a imagem vale assim que você a envia.
      </p>
      <div className="email-editor">
        <div className="email-editor-form">
          <div className="brand-layout-options-stack" role="radiogroup" aria-label="Layout da tela de login">
            {([['centered', 'Centralizado', 'Card de login no centro da tela, sem imagem.'],
              ['split', 'Dividido, com imagem', 'Login à esquerda e uma imagem à direita (ou um degradê com as cores da marca).']] as const)
              .map(([value, title, text]) => (
                <label key={value} className="card visibility-option brand-layout-option">
                  <input type="radio" name="login_layout" checked={layout === value} onChange={() => setLayout(value)} />
                  <div>
                    <div className="brand-layout-option-title">{title}</div>
                    <div className="field-hint">{text}</div>
                  </div>
                </label>
              ))}
          </div>
          {layout === 'split' && (
            <div className="brand-login-image">
              <ImageUploadField label="Imagem do painel direito" hint="Recomendado: imagem vertical, boa resolução."
                imageUrl={brand.login_image_url} onUpload={send}
                onRemove={brand.login_image_url ? () => void run(() => api('/appearance/login-image', 'DELETE'), 'Imagem de login removida.') : undefined} />
            </div>
          )}
        </div>
        <div className="email-editor-preview">
          <aside aria-label="Prévia da tela de login">
            <h3 className="brand-preview-title">Prévia da tela de login</h3>
            <Frame brand={brand} height={440}>
              <AuthLayout layout={layout} image={brand.login_image_url}>
                <img src={brand.logo_url ?? '/icon.svg'} alt="" className="auth-logo" />
                <div className="auth-title">Entrar no {brand.company_name}</div>
                <p className="auth-subtitle">Acesse suas tarefas e projetos</p>
                <div className="auth-form">
                  <label className="field">E-mail<input className="input" value="voce@empresa.com" readOnly tabIndex={-1} /></label>
                  <label className="field">Senha<input className="input" type="password" value="********" readOnly tabIndex={-1} /></label>
                  <button className="btn btn-primary btn-block" type="button" tabIndex={-1}>Entrar</button>
                </div>
              </AuthLayout>
            </Frame>
          </aside>
        </div>
      </div>
      <div className="modal-actions-sticky">
        <button className="btn btn-primary btn-sm" disabled={layout === brand.login_layout}
          onClick={async () => {
            if (await run(() => api('/appearance', 'PUT', { login_layout: layout }), 'Tela de login salva.')) onClose()
          }}>Salvar</button>
        <button className="btn btn-ghost btn-sm" onClick={onClose}>Fechar</button>
      </div>
    </Modal>
  )
}

const PARTS: [keyof ScreenTexts, string][] = [['title', 'Título'], ['message', 'Mensagem'], ['button', 'Texto do botão']]

/** Titulo, mensagem e botao de uma tela de aviso, com a previa ao lado. Campo em branco usa o texto padrao. */
export function TextScreenModal({ brand, id, onClose }: { brand: Appearance; id: ScreenId; onClose: () => void }) {
  const toast = useToast()
  const screen = SCREENS.find((s) => s.id === id)!
  const saved = (part: keyof ScreenTexts) => brand.texts[`${id}_${part}`] ?? ''
  const [form, setForm] = useState<ScreenTexts>({ title: saved('title'), message: saved('message'), button: saved('button') })
  const [error, setError] = useState('')
  const dirty = PARTS.some(([part]) => form[part].trim() !== saved(part))
  const shown = (part: keyof ScreenTexts) => form[part].trim() || screen.defaults[part]

  async function persist(values: ScreenTexts, done: string) {
    setError('')
    try {
      await api('/appearance', 'PUT', { texts: Object.fromEntries(PARTS.map(([part]) => [`${id}_${part}`, values[part]])) })
      await loadAppearance()
      toast(done)
      onClose()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Modal title={screen.label} onClose={onClose} wide>
      <p className="settings-section-desc">{screen.description}</p>
      <div className="email-editor">
        <div className="email-editor-form">
          {PARTS.map(([part, label]) => {
            const props = {
              id: `screen-${part}`, className: 'input', value: form[part], placeholder: screen.defaults[part], maxLength: TEXT_MAX[part],
              onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [part]: e.target.value })),
            }
            return (
              <div key={part} className="field">
                <label htmlFor={props.id}>{label}</label>
                {part === 'message' ? <textarea {...props} rows={3} style={{ resize: 'vertical' }} /> : <input {...props} />}
                <span className="field-hint">{form[part].length}/{TEXT_MAX[part]}. Em branco, usa o texto padrão.</span>
              </div>
            )
          })}
        </div>
        <div className="email-editor-preview">
          <aside aria-label={`Prévia: ${screen.label}`}>
            <h3 className="brand-preview-title">Prévia</h3>
            <Frame brand={brand} height={360}>
              <ScreenView preview style={{ minHeight: 0, height: '100%' }} logo={brand.logo_url} code={screen.code}
                texts={{ title: shown('title'), message: shown('message'), button: shown('button') }} />
            </Frame>
          </aside>
        </div>
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="modal-actions-sticky">
        <button className="btn btn-primary btn-sm" disabled={!dirty} onClick={() => void persist(form, 'Tela salva.')}>Salvar</button>
        <button className="btn btn-ghost btn-sm" onClick={onClose}>Cancelar</button>
        {PARTS.some(([part]) => saved(part)) && (
          <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }}
            onClick={() => void persist({ title: '', message: '', button: '' }, 'Tela restaurada ao texto padrão.')}>
            Restaurar o texto padrão
          </button>
        )}
      </div>
    </Modal>
  )
}
