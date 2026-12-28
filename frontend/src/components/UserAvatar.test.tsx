import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { Pictures } from '../pictures.ts'
import UserAvatar from './UserAvatar.tsx'

afterEach(cleanup)

it('mostra a foto da pessoa e volta para as iniciais se ela falhar', () => {
  const { container } = render(<Pictures.Provider value={{ 'Ana Souza': 'https://bi.exemplo.com/a.jpg' }}><UserAvatar name="Ana Souza" /></Pictures.Provider>)
  const photo = container.querySelector('img')!
  expect(photo.getAttribute('src')).toBe('https://bi.exemplo.com/a.jpg')
  fireEvent.error(photo)
  expect(container.textContent).toBe('AS')
})
