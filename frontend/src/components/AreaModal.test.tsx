import { render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import type { Access, Workspace } from '../api.ts'
import AreaModal from './AreaModal.tsx'

vi.mock('../access.ts', () => ({ can: () => true }))
vi.mock('../toast.ts', () => ({ useToast: () => vi.fn() }))
vi.mock('../api.ts', () => ({ api: vi.fn(() => Promise.resolve([])) }))

const area = { id: 1, name: 'Dados', description: '', color: '#1E3A6B', symbol: '' } as Workspace
const open = (tab: 'general' | 'people') =>
  render(<AreaModal area={area} initialTab={tab} access={{} as Access} onClose={vi.fn()} onChange={vi.fn()} />)

afterEach(() => document.body.replaceChildren())

test('Membros mostra só as pessoas', async () => {
  open('people')
  expect(await screen.findByRole('dialog', { name: 'Membros da área' })).toBeTruthy()
  expect(screen.queryByRole('tab')).toBeNull()
  expect(screen.queryByText('Arquivar área')).toBeNull()
})

test('Configurações mostra só os dados da área', async () => {
  open('general')
  expect(await screen.findByRole('dialog', { name: 'Configurações da área' })).toBeTruthy()
  expect(screen.queryByRole('tab')).toBeNull()
  expect(screen.getByRole('button', { name: 'Salvar' })).toBeTruthy()
})
