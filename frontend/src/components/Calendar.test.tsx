import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import Calendar from './Calendar.tsx'

afterEach(cleanup)

test('escolhe um dia e vira o ano pelo calendario', () => {
  const pick = vi.fn()
  render(<Calendar value="2026-12-23" onPick={pick} />)
  fireEvent.click(screen.getByRole('button', { name: '31/12/2026' }))
  expect(pick).toHaveBeenLastCalledWith('2026-12-31')
  fireEvent.click(screen.getByRole('button', { name: 'Próximo mês' }))
  expect(screen.getByText('janeiro de 2027')).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: 'Tirar prazo' }))
  expect(pick).toHaveBeenLastCalledWith(null)
})
