import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import CardItems from './CardItems.tsx'

afterEach(cleanup)

it('mostra os itens no cartao e grava o que for marcado', async () => {
  const load = vi.fn().mockResolvedValue([{ id: 1, name: 'Checklist', items: [{ id: 7, text: 'Revisar texto', done: false }] }])
  const toggle = vi.fn().mockResolvedValue(true)
  render(<CardItems taskId={3} done={0} total={1} canEdit load={load} toggle={toggle} />)
  const box = (await screen.findByRole('checkbox')) as HTMLInputElement
  fireEvent.click(box)
  expect(toggle).toHaveBeenCalledWith(3, 7, true)
  expect(box.checked).toBe(true)
})
