import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import type { Task } from '../api.ts'
import ListView from './ListView.tsx'
import MonthView from './MonthView.tsx'
import { span } from './Timeline.tsx'

afterEach(cleanup)

const task = (id: number, title: string, due: string | null): Task =>
  ({ id, column_id: 1, lane_id: null, title, description: '', assignee_id: null, due, priority: 'Média' })
const tasks = [task(1, 'Beta', null), task(2, 'Alfa', new Date().toISOString().slice(0, 8) + '15')]

test('a lista ordena pelo titulo e abre a tarefa', () => {
  const open = vi.fn()
  render(<ListView tasks={tasks} columns={[{ id: 1, name: 'A fazer' }]} members={[]} onOpen={open} />)
  fireEvent.click(screen.getByRole('button', { name: 'Título' }))
  expect(screen.getAllByRole('row')[1].textContent).toContain('Alfa')
  fireEvent.click(screen.getByText('Alfa'))
  expect(open).toHaveBeenCalledWith(2)
})

test('o calendario mostra quem tem prazo e conta quem nao tem', () => {
  const open = vi.fn()
  render(<MonthView tasks={tasks} onOpen={open} />)
  expect(screen.getByText('1 sem prazo, fora do calendário')).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: 'Alfa' }))
  expect(open).toHaveBeenCalledWith(2)
})

test('a barra vai do inicio ao prazo', () => {
  expect(span(task(3, 'A', null))).toBeNull()
  const [start, end] = span({ ...task(3, 'A', '2027-01-10'), start: '2027-01-05' })!
  expect(end - start).toBe(5)
  // Inicio depois do prazo nao inverte a barra
  const [a, b] = span({ ...task(3, 'A', '2027-01-10'), start: '2027-02-01' })!
  expect(b - a).toBe(0)
})
