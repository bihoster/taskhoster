import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import AboutBoard from './AboutBoard.tsx'

afterEach(cleanup)

const project = { id: 3, name: 'Metas', description: '' }

function open(canEdit: boolean, onSave = vi.fn().mockResolvedValue(undefined)) {
  render(<AboutBoard project={project} area="Dados" columns={[]} tasks={[]} members={[]} canEdit={canEdit} onClose={vi.fn()} onSave={onSave} />)
  return onSave
}

test('grava o nome ao sair do campo e não aceita vazio', async () => {
  const onSave = open(true)
  const name = screen.getByRole('textbox', { name: 'Nome' }) as HTMLInputElement
  fireEvent.change(name, { target: { value: '  ' } })
  fireEvent.blur(name)
  expect(name.value).toBe('Metas')
  fireEvent.change(name, { target: { value: 'Metas do ano' } })
  fireEvent.blur(name)
  await waitFor(() => expect(onSave).toHaveBeenCalledWith({ name: 'Metas do ano' }))
  expect(onSave).toHaveBeenCalledTimes(1)
})

test('quem não organiza o quadro só lê', () => {
  open(false)
  expect(screen.queryByRole('textbox')).toBeNull()
})
