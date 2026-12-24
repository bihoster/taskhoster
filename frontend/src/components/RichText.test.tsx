import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import RichText from './RichText.tsx'

afterEach(cleanup)

test('formata sem interpretar HTML nem link perigoso', () => {
  const { container } = render(<RichText text={'**forte** e *leve*\n- um\n- dois\nveja https://example.com.\n<img src=x> javascript:alert(1)'} />)
  expect(container.querySelector('strong')!.textContent).toBe('forte')
  expect(container.querySelector('em')!.textContent).toBe('leve')
  expect(container.querySelectorAll('li')).toHaveLength(2)
  expect(screen.getByRole('link').getAttribute('href')).toBe('https://example.com')
  expect(screen.getAllByRole('link')).toHaveLength(1)
  expect(container.querySelector('img')).toBeNull()
})
