import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import ProjectPicker from './ProjectPicker.tsx'
import ViewTabs from './ViewTabs.tsx'

afterEach(cleanup)

test('busca o projeto e abre o primeiro com Enter', () => {
  const projects = [{ id: 1, name: 'Aplicativo', tasks: 22 }, { id: 2, name: 'Site institucional', tasks: 1 }]
  const pick = vi.fn()
  render(<ProjectPicker projects={projects} current={projects[0]} onPick={pick} />)
  fireEvent.click(screen.getByRole('button', { name: 'Projeto: Aplicativo' }))
  expect(screen.getByText('22 tarefas')).toBeTruthy()
  const search = screen.getByLabelText('Buscar projeto')
  fireEvent.change(search, { target: { value: 'site' } })
  fireEvent.keyDown(search, { key: 'Enter' })
  expect(pick).toHaveBeenCalledWith(2)
})

test('tecla troca a visao, menos quando se esta digitando', () => {
  const change = vi.fn()
  render(<><input aria-label="campo" /><ViewTabs view="board" onChange={change} /></>)
  fireEvent.keyDown(screen.getByLabelText('campo'), { key: '2' })
  expect(change).not.toHaveBeenCalled()
  fireEvent.keyDown(document.body, { key: '4' })
  expect(change).toHaveBeenCalledWith('timeline')
})
