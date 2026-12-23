import { useState, type FormEvent } from 'react'
import { api, type User } from '../api.ts'

export default function Login({ setup, onEnter }: { setup: boolean; onEnter: (user: User) => void }) {
  const [error, setError] = useState('')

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
    <main className="login">
      <form className="box" onSubmit={submit}>
        <p className="brand">taskhoster</p>
        <h1>{setup ? 'Criar o administrador' : 'Entrar'}</h1>
        {setup && <p className="subtitle">A primeira conta administra o sistema.</p>}
        {setup && <label>Nome<input name="name" required minLength={2} autoComplete="name" /></label>}
        <label>E-mail<input name="email" type="email" required autoComplete="username" /></label>
        <label>
          Senha
          <input name="password" type="password" required minLength={setup ? 10 : 1}
            autoComplete={setup ? 'new-password' : 'current-password'} />
        </label>
        {setup && <small>Pelo menos 10 caracteres.</small>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary">{setup ? 'Criar e entrar' : 'Entrar'}</button>
      </form>
    </main>
  )
}
