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
  fireEvent.click(screen.getByRole('button', { name: '1 sem prazo' }))
  expect(screen.getByRole('button', { name: 'Beta' })).toBeDefined()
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

test('altera so as tarefas marcadas', () => {
  const bulk = vi.fn(async () => undefined)
  const task = (id: number) => ({ id, column_id: 1, lane_id: null, title: `T${id}`, description: '', assignee_id: null, due: null, priority: 'Média' as const })
  render(<ListView tasks={[task(1), task(2)] as never} columns={[{ id: 1, name: 'A fazer' }, { id: 2, name: 'Feito' }]} members={[]}
    onOpen={() => undefined} onBulk={bulk} />)
  fireEvent.click(screen.getByRole('checkbox', { name: 'Marcar TH-2' }))
  fireEvent.click(screen.getByRole('button', { name: 'Mudar situação: Situação' }))
  fireEvent.click(screen.getByRole('option', { name: 'Feito' }))
  expect(bulk).toHaveBeenCalledWith([2], { column_id: 2 })
})

test('troca a situacao e a prioridade na propria linha, sem abrir a tarefa', () => {
  const change = vi.fn()
  const open = vi.fn()
  render(<ListView tasks={[tasks[0]]} columns={[{ id: 1, name: 'A fazer' }, { id: 2, name: 'Feito' }]} members={[]} onOpen={open} onChange={change} />)
  fireEvent.click(screen.getByRole('button', { name: 'Situação: A fazer' }))
  fireEvent.click(screen.getByRole('option', { name: 'Feito' }))
  expect(change).toHaveBeenCalledWith(1, { column_id: 2 })
  fireEvent.click(screen.getByRole('button', { name: 'Prioridade: Média' }))
  fireEvent.click(screen.getByRole('option', { name: /Alta/ }))
  expect(change).toHaveBeenCalledWith(1, { priority: 'Alta' })
  expect(open).not.toHaveBeenCalled()
})

test('soltar uma tarefa sem prazo num dia define o prazo', () => {
  const change = vi.fn()
  render(<MonthView tasks={tasks} onOpen={() => undefined} onChange={change} />)
  const today = new Date().toLocaleDateString('en-CA')
  const [y, m] = today.split('-')
  const dataTransfer = { types: ['application/x-taskhoster-due'], getData: () => '1', setData: () => undefined }
  fireEvent.drop(screen.getByRole('group', { name: `20/${m}/${y}` }), { dataTransfer })
  expect(change).toHaveBeenCalledWith(1, { due: `${y}-${m}-20` })
})
