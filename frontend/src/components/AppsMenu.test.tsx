import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import AppsMenu from './AppsMenu.tsx'

afterEach(cleanup)

it('leva ao BI e a pagina de servicos do portal', () => {
  render(<AppsMenu portal="https://bi.exemplo.com/" />)
  fireEvent.click(screen.getByRole('button', { name: 'Módulos' }))
  expect(screen.getByRole('link', { name: /BI/ }).getAttribute('href')).toBe('https://bi.exemplo.com')
  expect(screen.getByRole('link', { name: /Outros serviços/ }).getAttribute('href')).toBe('https://bi.exemplo.com/services')
})
