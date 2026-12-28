import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import MyTasks from './MyTasks.tsx'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('soltar um cartão em Hoje muda o prazo dele', async () => {
  const task = { task_id: 7, title: 'Formulário', due: null, priority: 'Alta', column: 'A fazer', workspace_id: 3, project_id: 5, area: 'Geral', project: 'Site novo' }
  const calls: { path: string; body?: string }[] = []
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') calls.push({ path, body: init.body as string })
    return new Response(JSON.stringify(path.endsWith('my-tasks') ? [task] : []), { status: 200 })
  })
  render(<MyTasks onOpen={() => undefined} areas={[]} access={{ system: [], areas: {} } as never} onBoard={() => undefined} />)
  await screen.findByText('Formulário')
  const dataTransfer = { types: ['application/x-th-mine'], getData: () => '7', setData: () => undefined }
  fireEvent.drop(screen.getByRole('region', { name: 'Hoje' }), { dataTransfer })
  await waitFor(() => expect(calls[0]?.path).toBe('/api/workspaces/3/tasks/7'))
  expect(JSON.parse(calls[0].body!).due).toBe(new Date().toLocaleDateString('en-CA'))
})
