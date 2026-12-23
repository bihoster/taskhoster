import { useCallback, useState, type FormEvent } from 'react'
import { api, type User } from '../api.ts'
import { useAppearance } from '../branding.ts'
import AuthLayout from '../components/AuthLayout.tsx'
import GoogleLoginButton from '../components/GoogleLoginButton.tsx'

export default function Login({ setup, onEnter }: { setup: boolean; onEnter: (user: User) => void }) {
  const brand = useAppearance()
  const [creating, setCreating] = useState(false)
  const [forgot, setForgot] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const register = creating && brand.allow_registration && !setup
  const newAccount = setup || register

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    const data = Object.fromEntries(new FormData(event.currentTarget))
    try {
      if (forgot) {
        await api('/auth/forgot', 'POST', { email: data.email })
        setForgot(false)
        setNotice('Se houver uma conta com esse e-mail, o link chega em instantes.')
      } else if (register) {
        await api('/auth/register', 'POST', data)
        setCreating(false)
        setNotice('Conta criada. Entre com o seu e-mail e senha.')
      } else {
        onEnter(await api<User>(setup ? '/auth/setup' : '/auth/login', 'POST', data))
      }
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const withGoogle = useCallback(async (id_token: string) => {
    setError('')
    try {
      onEnter(await api<User>('/auth/google', 'POST', { id_token }))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [onEnter])

  function swap() {
    setError('')
    setNotice('')
    setCreating(!creating)
  }

  return (
    <AuthLayout layout={brand.login_layout} image={brand.login_image_url}>
      <img src={brand.logo_url ?? '/icon.svg'} alt="" className="auth-logo" />
      <h1 className="auth-title">{setup ? 'Criar o administrador' : forgot ? 'Esqueci minha senha' : register ? 'Criar conta' : `Entrar no ${brand.company_name}`}</h1>
      <p className="auth-subtitle">{setup ? 'A primeira conta administra o sistema.' : forgot ? 'Enviamos um link para você criar uma senha nova.' : 'Acesse suas tarefas e projetos'}</p>
      {notice && <p className="muted" role="status">{notice}</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <form className="auth-form" onSubmit={submit} key={forgot ? 'forgot' : register ? 'register' : 'login'}>
        {newAccount && <label className="field">Nome<input className="input" name="name" required minLength={2} autoComplete="name" /></label>}
        <label className="field">E-mail
          <input className="input" name="email" type="email" required autoComplete="username" placeholder="voce@empresa.com" />
        </label>
        {!forgot && <label className="field">Senha
          <input className="input" name="password" type="password" required minLength={newAccount ? 10 : 1}
            placeholder="********" autoComplete={newAccount ? 'new-password' : 'current-password'} />
        </label>}
        {newAccount && <span className="muted">Pelo menos 10 caracteres.</span>}
        <button className="btn btn-primary btn-block">{setup ? 'Criar e entrar' : forgot ? 'Enviar link' : register ? 'Criar conta' : 'Entrar'}</button>
      </form>
      {!setup && !register && brand.password_reset && (
        <p className="auth-footer">
          <button type="button" className="link-button" onClick={() => { setError(''); setNotice(''); setForgot(!forgot) }}>
            {forgot ? 'Voltar para a entrada' : 'Esqueci minha senha'}
          </button>
        </p>
      )}
      {!setup && !register && !forgot && brand.google_enabled && brand.google_client_id && (
        <div className="auth-google"><GoogleLoginButton clientId={brand.google_client_id} onCredential={withGoogle} /></div>
      )}
      {!setup && !forgot && brand.allow_registration && (
        <p className="auth-footer">
          {register ? 'Já tem conta? ' : 'Não tem conta? '}
          <button type="button" className="link-button" onClick={swap}>{register ? 'Entrar' : 'Criar conta'}</button>
        </p>
      )}
      {brand.support_email && (
        <p className="auth-footer">Problemas para entrar? <a href={`mailto:${brand.support_email}`}>{brand.support_email}</a></p>
      )}
    </AuthLayout>
  )
}
