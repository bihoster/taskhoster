import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, test } from 'vitest'
import PeoplePicker from './PeoplePicker.tsx'

const people = [{ id: 1, name: 'João Exemplo', email: 'joao@example.com' }, { id: 2, name: 'Bia Teste', email: 'bia@example.com' }]

afterEach(cleanup)

function Host() {
  const [chosen, setChosen] = useState<number[]>([])
  return <PeoplePicker people={people} chosen={chosen} onAdd={(ids) => setChosen((now) => [...now, ...ids])}
    onRemove={(id) => setChosen((now) => now.filter((other) => other !== id))} />
}

test('acha sem acento, inclui com Enter e remove', () => {
  render(<Host />)
  const field = screen.getByRole('combobox', { name: 'Convidar pessoas' })
  fireEvent.change(field, { target: { value: 'joao' } })
  expect(screen.getAllByRole('option')).toHaveLength(1)
  fireEvent.keyDown(field, { key: 'Enter' })
  fireEvent.click(screen.getByRole('button', { name: 'Remover João Exemplo' }))
  expect(screen.queryByRole('button', { name: 'Remover João Exemplo' })).toBeNull()
})

test('colar varios e-mails inclui os conhecidos e avisa o resto', () => {
  render(<Host />)
  fireEvent.paste(screen.getByRole('combobox'), { clipboardData: { getData: () => 'joao@example.com, bia@example.com; x@example.com' } })
  expect(screen.getAllByRole('button', { name: /^Remover/ })).toHaveLength(2)
  expect(screen.getByRole('status').textContent).toContain('x@example.com')
})
