import { render, screen, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import ProjectColumns from './ProjectColumns.tsx'

test('cada projeto fica na coluna da sua situação', () => {
  const card = { id: 7, project: { id: 7, name: 'Painel', situation: 'andamento' as const }, content: 'Painel' }
  render(<ProjectColumns cards={[card]} />)

  expect(within(screen.getByRole('region', { name: 'Em andamento' })).getByText('Painel')).toBeTruthy()
  expect(within(screen.getByRole('region', { name: 'Planejado' })).queryByText('Painel')).toBeNull()
  expect(screen.queryByRole('region', { name: 'Encerrado' })).toBeNull()
})
