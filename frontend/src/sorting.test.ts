import { expect, test } from 'vitest'
import type { Task } from './api.ts'
import { orderMoves, sortTasks } from './sorting.ts'

const task = (id: number, more: Partial<Task>): Task =>
  ({ id, column_id: 1, lane_id: null, title: 'x', description: '', assignee_id: null, due: null, priority: 'Média', ...more })

test('ordena por prazo, com quem nao tem no fim', () => {
  const tasks = [task(1, {}), task(2, { due: '2027-02-01' }), task(3, { due: '2027-01-01' })]
  expect(sortTasks(tasks, 'due').map((t) => t.id)).toEqual([3, 2, 1])
})

test('so move o que esta fora do lugar', () => {
  expect(orderMoves([1, 2, 3], [1, 2, 3])).toEqual([])
  expect(orderMoves([1, 2, 3], [3, 1, 2])).toEqual([{ id: 3, before_id: 1 }])
})
