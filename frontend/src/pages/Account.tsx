import { useState, type FormEvent } from 'react'
import { api, type User, type Workspace } from '../api.ts'
import PageTitle from '../components/PageTitle.tsx'
import PortalAccount from '../components/PortalAccount.tsx'
import UserAvatar from '../components/UserAvatar.tsx'
import { useToast } from '../toast.ts'

export default function Account({ user, onUser, areas }: { user: User; onUser: (user: User) => void; areas: Workspace[] }) {
  const toast = useToast()
  const [name, setName] = useState(user.name)
  const [nameError, setNameError] = useState('')
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' })
  const [error, setError] = useState('')

  async function saveName(event: FormEvent) {
    event.preventDefault()
    setNameError('')
    try {
      const saved = await api<User>('/auth/me', 'PATCH', { name })
      onUser(saved)
      setName(saved.name)
      toast('Nome atualizado.')
    } catch (e) {
      setNameError((e as Error).message)
    }
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (passwords.next !== passwords.confirm) return setError('A confirmação não é igual à nova senha.')
    try {
      await api('/auth/password', 'POST', { current_password: passwords.current, new_password: passwords.next })
      setPasswords({ current: '', next: '', confirm: '' })
      toast('Senha alterada. As outras sessões foram encerradas.')
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const summary = [
    ['Membro desde', new Date(`${user.created_at}Z`).toLocaleDateString('pt-BR', { dateStyle: 'long' })],
    ['Tipo de acesso', user.is_admin ? 'Administrador da plataforma' : 'Usuário'],
    ['Áreas de trabalho', areas.map((a) => a.name).join(', ') || 'Nenhuma'],
  ]
  const field = (key: keyof typeof passwords, label: string, auto: string) => (
    <label className="field">
      {label}
      <input className="input" type="password" required autoComplete={auto} value={passwords[key]}
        minLength={key === 'current' ? 1 : 10} maxLength={72}
        onChange={(e) => setPasswords({ ...passwords, [key]: e.target.value })} />
    </label>
  )

  if (user.portal) return <PortalAccount user={user} portal={user.portal} />

  return (
    <>
      <PageTitle icon="manage_accounts" subtitle="Gerencie o seu nome e a sua senha.">Minha conta</PageTitle>
      <div className="account-identity">
        <UserAvatar name={user.name} pictureUrl={user.picture_url} large />
        <div>
          <div style={{ fontWeight: 600, fontSize: 16 }}>{user.name}</div>
          <div className="muted">{user.email}</div>
        </div>
      </div>

      <div className="settings-section">
        <h2 className="settings-section-title">Resumo da conta</h2>
        <dl className="account-summary">
          {summary.map(([label, value]) => (
            <div key={label} className="account-summary-row"><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      </div>

      <div className="settings-section">
        <h2 className="settings-section-title">Meus dados</h2>
        <p className="settings-section-desc">O nome aparece no menu da conta e nas tarefas. O e-mail identifica a sua conta e não muda.</p>
        <form className="narrow-form" onSubmit={saveName}>
          <label className="field">Nome
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={120} />
          </label>
          <label className="field">E-mail<input className="input" value={user.email} readOnly disabled /></label>
          {nameError && <p className="auth-error" role="alert">{nameError}</p>}
          <div><button className="btn btn-primary" disabled={name.trim() === user.name}>Salvar nome</button></div>
        </form>
      </div>

      <div className="settings-section">
        <h2 className="settings-section-title">Senha</h2>
        <p className="settings-section-desc">Ao trocar a senha, as outras sessões abertas pedem login de novo. A sua continua aberta.</p>
        {user.google && <p className="muted">Você também entra com o Google. Se criou a conta só pelo Google, não há senha para trocar aqui.</p>}
        <form className="narrow-form" onSubmit={savePassword}>
          {field('current', 'Senha atual', 'current-password')}
          {field('next', 'Nova senha', 'new-password')}
          {field('confirm', 'Confirmar nova senha', 'new-password')}
          {error && <p className="auth-error" role="alert">{error}</p>}
          <div><button className="btn btn-primary">Alterar senha</button></div>
        </form>
      </div>
    </>
  )
}
