import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import Notices from './Notices.tsx'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const notice = (id: number, text: string, kind: string | null) =>
  ({ id, text, kind, read: false, at: '2026-12-24T12:00:00Z', workspace_id: 1, project_id: 1, task_id: id })

test('junta os avisos de prazo e deixa a mencao separada', async () => {
  const list = [notice(1, 'Bruno mencionou voce', null), notice(2, 'TH-2 atrasada', 'late'), notice(3, 'TH-3 atrasada', 'late')]
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(list), { headers: { 'Content-Type': 'application/json' } })))
  render(<Notices onOpen={() => undefined} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Avisos (2)' }))
  expect(screen.getByText('Bruno mencionou voce')).toBeTruthy()
  expect(screen.getByText('2 tarefas suas estão atrasadas')).toBeTruthy()
})
