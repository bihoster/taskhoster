import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import AppsMenu from './AppsMenu.tsx'

afterEach(cleanup)

vi.mock('../api.ts', () => ({ api: vi.fn(() => Promise.resolve([{ name: 'n8n', url: 'https://n8n.exemplo.com', icon: 'hub', tab: true }])) }))

it('leva ao BI, aos outros servicos e a pagina de servicos do portal', async () => {
  render(<AppsMenu portal="https://bi.exemplo.com/" />)
  fireEvent.click(screen.getByRole('button', { name: 'Serviços' }))
  expect(screen.getByRole('link', { name: /BI/ }).getAttribute('href')).toBe('https://bi.exemplo.com')
  expect(screen.getByRole('link', { name: /Ver todos/ }).getAttribute('href')).toBe('https://bi.exemplo.com/services')
  expect((await screen.findByRole('link', { name: /n8n/ })).getAttribute('href')).toBe('https://n8n.exemplo.com')
})
