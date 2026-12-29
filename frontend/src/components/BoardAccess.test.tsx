import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import BoardAccess from './BoardAccess.tsx'

const mocks = vi.hoisted(() => ({ api: vi.fn() }))
vi.mock('../api.ts', () => ({ api: mocks.api }))
vi.mock('../toast.ts', () => ({ useToast: () => vi.fn() }))

const people = [{ id: 1, name: 'Ana', email: 'ana@example.com' }, { id: 2, name: 'Beto', email: 'beto@example.com' }]
const current = { base_level: null, users: [], groups: [], all_groups: [{ id: 7, name: 'Gestores' }], people }
const group = { id: 7, name: 'Gestores', is_default: false, members: [2], areas: [1] }

function server(members = people, groups = [group]) {
  mocks.api.mockImplementation((path: string, method?: string) => Promise.resolve(method ? undefined
    : path.endsWith('/access') ? current : path.endsWith('/members') ? members : path.endsWith('/groups') ? groups : people))
}

function open(manage = true) {
  render(<BoardAccess areaId={1} projectId={3} name="Metas" me={1} isPublic={false} invite manage={manage} onClose={vi.fn()} onChange={vi.fn()} />)
}

const put = (body: object) => expect(mocks.api).toHaveBeenCalledWith('/workspaces/1/projects/3/access', 'PUT', body)

afterEach(() => { cleanup(); mocks.api.mockReset() })

test('muda o nível na hora e dá para desfazer', async () => {
  server()
  open()
  const beto = await screen.findByRole('combobox', { name: 'Acesso de Beto' })
  fireEvent.change(beto, { target: { value: '1' } })
  await waitFor(() => put({ base_level: null, users: [{ id: 2, level: 1 }], groups: [] }))
  fireEvent.click(await screen.findByRole('button', { name: 'Desfazer' }))
  await waitFor(() => put({ base_level: null, users: [], groups: [] }))
})

test('personalizar grava os itens marcados', async () => {
  server()
  open()
  fireEvent.change(await screen.findByRole('combobox', { name: 'Acesso de Gestores' }), { target: { value: 'custom' } })
  await waitFor(() => put({ base_level: null, users: [], groups: [{ id: 7, level: 1, keys: [] }] }))
})

test('a interrogação explica os níveis', async () => {
  server()
  open()
  expect(screen.queryByRole('tooltip')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Entenda os níveis de permissão' }))
  expect(screen.getByRole('tooltip').textContent).toContain('Colaborador')
})

test('o campo de adicionar aceita um grupo', async () => {
  server([people[0]], [{ ...group, areas: [] }])
  open()
  await screen.findByRole('combobox', { name: 'Acesso de Ana' })
  fireEvent.focus(screen.getByRole('combobox', { name: 'Convidar pessoas' }))
  fireEvent.click(await screen.findByRole('option', { name: /Gestores/ }))
  await waitFor(() => expect(mocks.api).toHaveBeenCalledWith('/workspaces/1/groups/7', 'PUT'))
})

test('quem só cuida dos participantes remove, sem ver os níveis', async () => {
  server()
  open(false)
  const beto = await screen.findByRole('combobox', { name: 'Acesso de Beto' })
  expect(screen.queryByRole('option', { name: 'Leitor' })).toBeNull()
  fireEvent.change(beto, { target: { value: 'remove' } })
  await waitFor(() => expect(mocks.api).toHaveBeenCalledWith('/workspaces/1/members/2', 'DELETE'))
  expect(mocks.api).not.toHaveBeenCalledWith('/workspaces/1/projects/3/access')
})
