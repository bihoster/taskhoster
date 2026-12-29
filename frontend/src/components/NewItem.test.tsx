import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import * as client from '../api.ts'
import NewItem from './NewItem.tsx'

test('cria a pasta nova junto com o projeto', async () => {
  const api = vi.spyOn(client, 'api').mockImplementation(async (path) => (path.endsWith('folders') ? { id: 3 } : { id: 9 }) as never)
  const onProject = vi.fn()
  const area = { id: 1, name: 'Dados' } as client.Workspace
  render(<NewItem areas={[area]} folders={{}} start={{ areaId: 1 }} onClose={() => undefined} onProject={onProject} onFolder={async () => undefined} />)

  const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
  fill('Nome', 'Painel')
  fill('Pasta', 'new')
  fill('Nome da pasta', 'Power BI')
  fireEvent.click(screen.getByRole('button', { name: 'Criar' }))

  await waitFor(() => expect(onProject).toHaveBeenCalledWith(1, 9))
  expect(api).toHaveBeenNthCalledWith(1, '/workspaces/1/folders', 'POST', { name: 'Power BI' })
  expect(api).toHaveBeenNthCalledWith(2, '/workspaces/1/projects', 'POST', { name: 'Painel', folder_id: 3 })
  api.mockRestore()
})
