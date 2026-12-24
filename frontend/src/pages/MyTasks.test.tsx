import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import MyTasks from './MyTasks.tsx'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const task = (id: number, title: string, due: string | null) =>
  ({ task_id: id, title, due, priority: 'Média', column: 'A fazer', workspace_id: 1, project_id: 1, area: 'Dados', project: 'Painéis' })

test('separa por prazo e abre a tarefa', async () => {
  const list = [task(1, 'Velha', '2020-01-01'), task(2, 'Solta', null)]
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(list), { headers: { 'Content-Type': 'application/json' } })))
  const open = vi.fn()
  render(<MyTasks onOpen={open} />)
  fireEvent.click(await screen.findByText('Velha'))
  expect(open).toHaveBeenCalledWith(list[0])
  expect(screen.getByRole('heading', { name: 'Atrasadas 1' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Sem prazo 1' })).toBeTruthy()
})
