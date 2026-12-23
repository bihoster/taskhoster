import { useEffect, useState } from 'react'
import { api, ApiError, type User } from './api.ts'
import { loadAppearance } from './branding.ts'
import Login from './pages/Login.tsx'
import Workspace from './Workspace.tsx'

type State = { kind: 'loading' } | { kind: 'offline' } | { kind: 'out'; setup: boolean } | { kind: 'in'; user: User }

async function start(): Promise<State> {
  try {
    return { kind: 'in', user: await api<User>('/auth/me') }
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401) return { kind: 'offline' }
  }
  try {
    const { needed } = await api<{ needed: boolean }>('/auth/setup')
    return { kind: 'out', setup: needed }
  } catch {
    return { kind: 'offline' }
  }
}

export default function App() {
  const [state, setState] = useState<State>({ kind: 'loading' })
  useEffect(() => { start().then(setState) }, [])
  useEffect(() => { loadAppearance() }, [])

  async function logout() {
    await api('/auth/logout', 'POST').catch(() => undefined)
    setState(await start())
  }

  if (state.kind === 'loading') return <p className="status">Carregando...</p>
  if (state.kind === 'offline') return <p className="status">O servidor não respondeu. Recarregue a página.</p>
  if (state.kind === 'out') return <Login setup={state.setup} onEnter={(user) => setState({ kind: 'in', user })} />
  return <Workspace user={state.user} onUser={(user) => setState({ kind: 'in', user })} onLogout={logout} />
}
