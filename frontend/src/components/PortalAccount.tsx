import { useEffect, useState } from 'react'
import { api, type User } from '../api.ts'
import PageTitle from './PageTitle.tsx'
import UserAvatar from './UserAvatar.tsx'

type Summary = {
  google: boolean; member_since: string | null; last_login: string | null; groups: string[]
  google_domain: string | null; google_workspace: boolean; locale: string | null
}

const GOOGLE_HINT = 'Não é possível editar: o seu login é feito pelo Google, então esta informação vem da sua conta Google.'

const date = (iso: string | null, withTime = false) => {
  const value = iso ? new Date(iso) : null
  if (!value || Number.isNaN(value.getTime())) return null
  return withTime ? value.toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' }) : value.toLocaleDateString('pt-BR', { dateStyle: 'long' })
}

function language(locale: string | null) {
  if (!locale) return null
  try {
    const name = new Intl.DisplayNames(['pt-BR'], { type: 'language' }).of(locale)
    return name ? name.charAt(0).toUpperCase() + name.slice(1) : locale
  } catch {
    return locale
  }
}

/** Logo "G" do Google, nas cores oficiais. */
function GoogleLogo() {
  return (
    <svg width="14" height="14" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}

/** Minha conta de quem entra pelo BIHoster: a mesma tela do portal, onde os dados sao alterados. */
export default function PortalAccount({ user, portal }: { user: User; portal: string }) {
  const [summary, setSummary] = useState<Summary | null>(null)
  useEffect(() => { api<Summary | null>('/portal-account').then(setSummary).catch(() => undefined) }, [])
  const google = !!summary?.google
  const account = `${portal}/account`

  const rows = [
    ['Membro desde', date(summary?.member_since ?? null)],
    ['Tipo de acesso', user.is_admin ? 'Administrador da plataforma' : 'Usuário'],
    ['Grupos', summary?.groups.join(', ')],
    ['Último login', date(summary?.last_login ?? null, true)],
    ['Dominio Google', summary?.google_domain && (summary.google_workspace ? `${summary.google_domain} (Google Workspace)` : summary.google_domain)],
    ['Idioma da conta Google', language(summary?.locale ?? null)],
  ].filter((row): row is [string, string] => !!row[1])

  return (
    <>
      <PageTitle icon="manage_accounts" subtitle="Gerencie o seu nome e a sua senha.">Minha conta</PageTitle>
      <div className="account-identity">
        <UserAvatar name={user.name} pictureUrl={user.picture_url} large />
        <div>
          <div style={{ fontWeight: 600, fontSize: 16 }}>{user.name}</div>
          <div style={{ color: 'var(--color-text-muted)', fontSize: 13 }}>{user.email}</div>
          {google && <span className="account-provider-badge" title="O login desta conta e feito pelo Google"><GoogleLogo />Verificado pelo Google</span>}
        </div>
      </div>

      <div className="settings-section">
        <h2 className="settings-section-title">Resumo da conta</h2>
        <dl className="account-summary">
          {rows.map(([label, value]) => <div key={label} className="account-summary-row"><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </div>

      <div className="settings-section">
        <h2 className="settings-section-title">Meus dados</h2>
        <p className="settings-section-desc">
          {google ? 'O nome e o email vêm da sua conta Google e não podem ser alterados aqui.'
            : <>O nome e o email vêm da sua conta no BIHoster. <a href={account}>Alterar no BIHoster</a></>}
        </p>
        <div style={{ maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label className="field" title={google ? GOOGLE_HINT : undefined}>Nome<input className="input" value={user.name} readOnly disabled /></label>
          <label className="field" title={google ? GOOGLE_HINT : undefined}>Email<input className="input" value={user.email} readOnly disabled /></label>
        </div>
      </div>

      <div className="settings-section">
        <h2 className="settings-section-title">Senha</h2>
        <p className="settings-section-desc">
          {google ? 'A sua conta entra pelo Google, então não há senha do BIHoster para trocar. A senha é gerenciada na sua conta Google.'
            : <>A senha é a do BIHoster. <a href={account}>Trocar no BIHoster</a></>}
        </p>
      </div>
    </>
  )
}
