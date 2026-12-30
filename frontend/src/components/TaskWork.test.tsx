import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import type { Task } from '../api.ts'
import TaskWork from './TaskWork.tsx'

const task = (assignee_ids: number[], paused_ids: number[] = []): Task =>
  ({ id: 7, column_id: 1, lane_id: null, title: 'x', description: '', assignee_ids, paused_ids, due: null, priority: 'Média' })

test('quem está de fora assume, e quem está dentro pausa, retoma e libera', () => {
  const act = vi.fn(async () => true)
  const view = render(<TaskWork task={task([2])} me={1} act={act} />)
  fireEvent.click(screen.getByRole('button', { name: 'Assumir' }))
  expect(act).toHaveBeenLastCalledWith('/tasks/7/assume', 'POST')
  expect(screen.queryByRole('button', { name: 'Pausar' })).toBeNull()

  view.rerender(<TaskWork task={task([1, 2])} me={1} act={act} />)
  fireEvent.click(screen.getByRole('button', { name: 'Pausar' }))
  expect(act).toHaveBeenLastCalledWith('/tasks/7/pause', 'POST')
  fireEvent.click(screen.getByRole('button', { name: 'Liberar' }))
  expect(act).toHaveBeenLastCalledWith('/tasks/7/release', 'POST')

  view.rerender(<TaskWork task={task([1], [1])} me={1} act={act} />)
  fireEvent.click(screen.getByRole('button', { name: 'Retomar' }))
  expect(act).toHaveBeenLastCalledWith('/tasks/7/resume', 'POST')
})
