import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import Composer from './Composer.tsx'

afterEach(cleanup)

test('Enter cria e deixa o campo aberto; Esc fecha', () => {
  const add = vi.fn(async () => true)
  render(<Composer label="Adicionar um cartão" placeholder="Título do cartão" submit="Adicionar cartão" maxLength={200} onAdd={add} />)
  fireEvent.click(screen.getByRole('button', { name: 'Adicionar um cartão' }))
  const field = screen.getByLabelText('Título do cartão') as HTMLTextAreaElement
  fireEvent.change(field, { target: { value: '  Revisar   contrato ' } })
  fireEvent.keyDown(field, { key: 'Enter' })
  expect(add).toHaveBeenCalledWith('Revisar contrato')
  expect(field.value).toBe('')
  fireEvent.keyDown(field, { key: 'Escape' })
  expect(screen.queryByLabelText('Título do cartão')).toBeNull()
})
