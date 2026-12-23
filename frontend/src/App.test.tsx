import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import App from './App.tsx'

afterEach(cleanup)

test('mostra o quadro com as colunas', () => {
  render(<App />)
  expect(screen.getByRole('region', { name: 'A fazer' })).toBeDefined()
  expect(screen.getByRole('region', { name: 'Concluído' })).toBeDefined()
})

test('mudar a situação move o cartão e grava no histórico', () => {
  render(<App />)
  fireEvent.click(screen.getByText('Revisar o acesso pelo celular'))
  fireEvent.change(screen.getByRole('combobox', { name: 'Situação' }), { target: { value: 'Concluído' } })
  const done = screen.getByRole('region', { name: 'Concluído' })
  expect(within(done).getByText('Revisar o acesso pelo celular')).toBeDefined()
  expect(screen.getByText(/moveu de "A fazer" para "Concluído"/)).toBeDefined()
})
