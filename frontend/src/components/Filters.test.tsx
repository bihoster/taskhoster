import { expect, test } from 'vitest'
import type { Task } from '../api.ts'
import { filterTasks, NO_FILTER } from './Filters.tsx'

const task = (id: number, more: Partial<Task>): Task =>
  ({ id, column_id: 1, lane_id: null, title: 'Revisão', description: '', assignee_ids: [], due: null, priority: 'Média', ...more })

const tasks = [
  task(1, { title: 'Relatório', assignee_ids: [9], due: '2020-01-01' }),
  task(2, { due: '2020-01-01', column_id: 2 }),
  task(3, { priority: 'Alta', label_ids: [4] }),
]
const ids = (change: Partial<typeof NO_FILTER>) => filterTasks(tasks, { ...NO_FILTER, ...change }, 2).map((t) => t.id)

test('filtra por texto sem acento, responsavel, prazo, prioridade e etiqueta', () => {
  expect(ids({})).toEqual([1, 2, 3])
  expect(ids({ text: 'relatorio' })).toEqual([1])
  expect(ids({ text: 'TH-3' })).toEqual([3])
  expect(ids({ assignee: [9] })).toEqual([1])
  // Marcar duas opcoes do mesmo grupo soma os resultados
  expect(ids({ assignee: [9, 0] })).toEqual([1, 2, 3])
  expect(ids({ status: ['done'] })).toEqual([2])
  // Quem esta na ultima coluna nao conta como atrasada
  expect(ids({ due: ['late'] })).toEqual([1])
  expect(ids({ due: ['none'] })).toEqual([3])
  expect(ids({ due: ['none', 'late'] })).toEqual([1, 3])
  expect(ids({ priority: ['Alta'], label: [4] })).toEqual([3])
})
