import { useState, type FormEvent } from 'react'
import { api, type User } from '../api.ts'
import { useAppearance } from '../branding.ts'
import AuthLayout from '../components/AuthLayout.tsx'

export default function Login({ setup, onEnter }: { setup: boolean; onEnter: (user: User) => void }) {
  const [error, setError] = useState('')
  const brand = useAppearance()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const data = Object.fromEntries(new FormData(event.currentTarget))
    try {
      onEnter(await api<User>(setup ? '/auth/setup' : '/auth/login', 'POST', data))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <AuthLayout layout={brand.login_layout} image={brand.login_image_url}>
        <img src={brand.logo_url ?? '/icon.svg'} alt="" className="auth-logo" />
        <h1 className="auth-title">{setup ? 'Criar o administrador' : `Entrar no ${brand.company_name}`}</h1>
        <p className="auth-subtitle">{setup ? 'A primeira conta administra o sistema.' : 'Acesse suas tarefas e projetos'}</p>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <form className="auth-form" onSubmit={submit}>
          {setup && <label className="field">Nome<input className="input" name="name" required minLength={2} autoComplete="name" /></label>}
          <label className="field">E-mail
            <input className="input" name="email" type="email" required autoComplete="username" placeholder="voce@empresa.com" />
          </label>
          <label className="field">Senha
            <input className="input" name="password" type="password" required minLength={setup ? 10 : 1}
              placeholder="********" autoComplete={setup ? 'new-password' : 'current-password'} />
          </label>
          {setup && <span className="muted">Pelo menos 10 caracteres.</span>}
          <button className="btn btn-primary btn-block">{setup ? 'Criar e entrar' : 'Entrar'}</button>
        </form>
        {brand.support_email && (
          <p className="auth-footer">Problemas para entrar? <a href={`mailto:${brand.support_email}`}>{brand.support_email}</a></p>
        )}
    </AuthLayout>
  )
}
