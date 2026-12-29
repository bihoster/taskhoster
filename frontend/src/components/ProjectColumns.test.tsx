import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import ProjectColumns from './ProjectColumns.tsx'

test('arrastar um cartão para outra coluna pede a mudança de situação', () => {
  const card = { id: 7, project: { id: 7, name: 'Painel' }, content: 'Painel' }
  const onMove = vi.fn()
  render(<ProjectColumns cards={[card]} closed={false} onMove={onMove} />)
  const dataTransfer = { getData: () => '7', setData: () => undefined }

  fireEvent.drop(screen.getByRole('region', { name: 'Planejado' }), { dataTransfer })
  expect(onMove).not.toHaveBeenCalled()
  fireEvent.drop(screen.getByRole('region', { name: 'Em andamento' }), { dataTransfer })
  expect(onMove).toHaveBeenCalledWith(card, 'andamento')
  expect(screen.queryByRole('region', { name: 'Encerrado' })).toBeNull()
})
