import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import App from './App.tsx'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const user = { id: 1, email: 'ana@example.com', name: 'Ana Exemplo', is_admin: true, active: true }
const task = { id: 7, column_id: 1, lane_id: null, title: 'Formulário', description: '', assignee_ids: [1], due: '2027-01-05', priority: 'Alta' }

// Servidor de mentira: cada caminho tem o seu status e corpo, e os pedidos ficam guardados
function server(routes: Record<string, [number, unknown]>) {
  const calls: { path: string; method: string; body?: string }[] = []
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    calls.push({ path, method: init?.method ?? 'GET', body: init?.body as string })
    const [status, body] = routes[path]
    return new Response(JSON.stringify(body), { status })
  })
  return calls
}

test('sem nenhuma conta, pede para criar o administrador', async () => {
  server({ '/api/auth/me': [401, {}], '/api/auth/setup': [200, { needed: true }] })
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Criar o administrador' })).toBeDefined()
})

test('mostra o aviso quando a senha está errada', async () => {
  server({
    '/api/auth/me': [401, {}],
    '/api/auth/setup': [200, { needed: false }],
    '/api/auth/login': [401, { detail: 'E-mail ou senha incorretos' }],
  })
  render(<App />)
  fireEvent.submit((await screen.findByRole('button', { name: 'Entrar' })).closest('form')!)
  expect((await screen.findByRole('alert')).textContent).toBe('E-mail ou senha incorretos')
})

test('mostra as tarefas do projeto e grava a mudança de situação', async () => {
  const calls = server({
    '/api/auth/me': [200, user],
    '/api/workspaces': [200, [{ id: 3, name: 'Geral' }]],
    '/api/workspaces/3/members': [200, [user]],
    '/api/workspaces/3/projects': [200, [{ id: 5, name: 'Site novo' }]],
    '/api/workspaces/3/projects/5/board': [200, { columns: [{ id: 1, name: 'A fazer' }, { id: 2, name: 'Concluído' }], lanes: [], tasks: [task] }],
    '/api/workspaces/3/tasks/7': [200, task],
    '/api/workspaces/3/tasks/7/attachments': [200, []],
    '/api/workspaces/3/tasks/7/comments': [200, []],
    '/api/workspaces/3/tasks/7/checklists': [200, []],
    '/api/notifications': [200, []],
    '/api/my-tasks': [200, []],
    '/api/workspaces/3/projects/5/sprints': [200, []],
    '/api/workspaces/3/projects/5/rules': [200, []],
    '/api/access/me': [200, { system: ['tarefa.editar'], areas: {} }],
    '/api/workspaces/3/tasks/7/history': [200, [{ who: 'Ana Exemplo', what: 'criou a tarefa', at: '2026-12-23T12:00:00Z' }]],
  })
  render(<App />)
  // Depois de entrar, a primeira tela e o Inicio
  fireEvent.click(await within(await screen.findByRole('complementary')).findByRole('button', { name: 'Projetos' }))
  fireEvent.click(await screen.findByRole('button', { name: /^Site novo/ }))
  fireEvent.click(await screen.findByText('Formulário'))
  // O historico comeca recolhido
  fireEvent.click(await screen.findByRole('button', { name: 'Mostrar detalhes' }))
  expect(await screen.findByText(/criou a tarefa/)).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: 'Lista: A fazer' }))
  fireEvent.click(screen.getByRole('option', { name: 'Concluído' }))
  await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toBe('{"column_id":2}'))
})
