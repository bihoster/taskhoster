import { useEffect, useState } from 'react'
import { api, ApiError, type User } from './api.ts'
import { loadAppearance, useAppearance } from './branding.ts'
import ErrorBoundary from './components/ErrorBoundary.tsx'
import ScreenView from './components/ScreenView.tsx'
import { screenTexts } from './screens.ts'
import Login from './pages/Login.tsx'
import ResetPassword from './pages/ResetPassword.tsx'
import Workspace from './Workspace.tsx'

type State = { kind: 'loading' } | { kind: 'offline' } | { kind: 'out'; setup: boolean } | { kind: 'portal'; url: string | null; message?: string } | { kind: 'in'; user: User }

async function start(): Promise<State> {
  let refused: string | undefined
  try {
    return { kind: 'in', user: await api<User>('/auth/me') }
  } catch (e) {
    if (!(e instanceof ApiError) || (e.status !== 401 && e.status !== 403)) return { kind: 'offline' }
    if (e.status === 403) refused = e.message
  }
  try {
    const { needed, bihoster, portal } = await api<{ needed: boolean; bihoster?: boolean; portal?: string | null }>('/auth/setup')
    if (bihoster) return { kind: 'portal', url: portal ?? null, message: refused }
    return { kind: 'out', setup: needed }
  } catch {
    return { kind: 'offline' }
  }
}

export default function App() {
  const brand = useAppearance()
  const [state, setState] = useState<State>({ kind: 'loading' })
  useEffect(() => { start().then(setState) }, [])
  useEffect(() => { loadAppearance() }, [])
  // O link do e-mail traz o codigo depois do #, que o navegador nao manda para o servidor
  const [resetToken, setResetToken] = useState(() => window.location.hash.match(/^#redefinir=([\w-]+)$/)?.[1])

  function finishReset() {
    window.history.replaceState(null, '', '/')
    setResetToken(undefined)
    start().then(setState)
  }

  async function logout() {
    // Pelo BIHoster a sessao e de la: sair daqui e voltar para o portal
    if (state.kind === 'in' && state.user.portal) return window.location.assign(state.user.portal)
    await api('/auth/logout', 'POST').catch(() => undefined)
    setState(await start())
  }

  // O sistema vive todo na raiz; qualquer outro endereco nao existe
  if (window.location.pathname !== '/') {
    return <ScreenView logo={brand.logo_url} code="404" texts={screenTexts('not_found', brand)} onAction={() => { window.location.href = '/' }} />
  }
  if (resetToken) return <ResetPassword token={resetToken} onDone={finishReset} />
  if (state.kind === 'loading') return <p className="status">Carregando...</p>
  if (state.kind === 'offline') return <p className="status">O servidor não respondeu. Recarregue a página.</p>
  if (state.kind === 'portal') {
    return (
      <p className="status">
        {state.message ?? 'Entre pelo BIHoster para abrir os projetos.'} {state.url && <a href={state.url}>Ir para o BIHoster</a>}
      </p>
    )
  }
  if (state.kind === 'out') return <Login setup={state.setup} onEnter={(user) => setState({ kind: 'in', user })} />
  return (
    <ErrorBoundary brand={brand}>
      <Workspace user={state.user} onUser={(user) => setState({ kind: 'in', user })} onLogout={logout} />
    </ErrorBoundary>
  )
}
