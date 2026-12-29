import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import DeleteBoard from './DeleteBoard.tsx'

afterEach(cleanup)

test('só apaga depois de digitar o nome do projeto', async () => {
  const onDelete = vi.fn().mockResolvedValue(undefined)
  render(<DeleteBoard name="Metas" onClose={vi.fn()} onDelete={onDelete} />)
  const button = screen.getByRole('button', { name: 'Apagar projeto' })
  expect(button.hasAttribute('disabled')).toBe(true)
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Metas' } })
  fireEvent.click(button)
  await waitFor(() => expect(onDelete).toHaveBeenCalled())
})
