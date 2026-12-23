import { useState, type FormEvent } from 'react'
import { api } from '../api.ts'
import { useAppearance } from '../branding.ts'
import AuthLayout from '../components/AuthLayout.tsx'

export default function ResetPassword({ token, onDone }: { token: string; onDone: () => void }) {
  const brand = useAppearance()
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const data = new FormData(event.currentTarget)
    if (data.get('password') !== data.get('confirm')) return setError('A confirmação não é igual à nova senha.')
    try {
      await api('/auth/reset', 'POST', { token, password: data.get('password') })
      setDone(true)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <AuthLayout layout={brand.login_layout} image={brand.login_image_url}>
      <img src={brand.logo_url ?? '/icon.svg'} alt="" className="auth-logo" />
      <h1 className="auth-title">Criar senha nova</h1>
      {done ? (
        <>
          <p className="auth-subtitle" role="status">Senha trocada. Entre com a senha nova.</p>
          <button className="btn btn-primary btn-block" onClick={onDone}>Ir para a entrada</button>
        </>
      ) : (
        <form className="auth-form" onSubmit={submit}>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <label className="field">Nova senha<input className="input" name="password" type="password" required minLength={10} autoComplete="new-password" /></label>
          <label className="field">Confirmar nova senha<input className="input" name="confirm" type="password" required minLength={10} autoComplete="new-password" /></label>
          <span className="muted">Pelo menos 10 caracteres.</span>
          <button className="btn btn-primary btn-block">Salvar senha</button>
          <button type="button" className="link-button" onClick={onDone}>Voltar para a entrada</button>
        </form>
      )}
    </AuthLayout>
  )
}
