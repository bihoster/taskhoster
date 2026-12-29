import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import type { Access, User, Workspace } from '../api.ts'
import People from '../pages/People.tsx'
import PersonAreas from './PersonAreas.tsx'
import AddPerson from './AddPerson.tsx'
import PermissionsModal from './PermissionsModal.tsx'
import AreaSettings from '../pages/AreaSettings.tsx'

const mocks = vi.hoisted(() => ({ api: vi.fn() }))
vi.mock('../api.ts', () => ({ api: mocks.api }))
vi.mock('../toast.ts', () => ({ useToast: () => vi.fn() }))

const area = { id: 1, name: 'Dados', description: '', color: '#1E3A6B', symbol: '' } as Workspace
const people = [{ id: 1, name: 'Ana', email: 'ana@example.com', is_admin: true }, { id: 2, name: 'Beto', email: 'beto@example.com' }]

afterEach(() => { cleanup(); mocks.api.mockReset() })

const access = { system: ['usuarios.gerenciar'], areas: { '1': ['area.participantes'] } } as unknown as Access
const me = people[0] as unknown as User

test('a tela de pessoas filtra pela área, pelo nome e remove só depois de confirmar', async () => {
  mocks.api.mockResolvedValue(people)
  const onArea = vi.fn()
  render(<People me={me} access={access} areas={[area]} area={area} onArea={onArea} onSaved={vi.fn()} onLeft={vi.fn()} />)
  expect(await screen.findByText('Beto')).toBeTruthy()
  expect(mocks.api).toHaveBeenCalledWith('/workspaces/1/members')
  fireEvent.change(screen.getByRole('searchbox', { name: 'Filtrar pessoas' }), { target: { value: 'bet' } })
  expect(screen.queryByText('Ana')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Mais opções' }))
  fireEvent.click(screen.getByRole('button', { name: 'Remover da área' }))
  expect(mocks.api).not.toHaveBeenCalledWith('/workspaces/1/members/2', 'DELETE')
  fireEvent.click(screen.getByRole('button', { name: 'Remover' }))
  await waitFor(() => expect(mocks.api).toHaveBeenCalledWith('/workspaces/1/members/2', 'DELETE'))
  fireEvent.change(screen.getByRole('combobox', { name: 'Área' }), { target: { value: '' } })
  expect(onArea).toHaveBeenCalledWith(undefined)
})

test('configurações mostra a área e edita pelo lápis', async () => {
  mocks.api.mockResolvedValue({})
  const onChange = vi.fn()
  render(<AreaSettings area={area} onChange={onChange} onArchived={vi.fn()} />)
  expect(screen.queryByRole('textbox')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Editar o nome e a descrição' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Nome' }), { target: { value: 'BI' } })
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
  await waitFor(() => expect(onChange).toHaveBeenCalled())
  expect(mocks.api).toHaveBeenCalledWith('/workspaces/1', 'PATCH', { name: 'BI', description: '' })
})

test('a cor vale no clique, sem salvar, e não há botão Pronto', async () => {
  mocks.api.mockResolvedValue({})
  const onChange = vi.fn()
  render(<AreaSettings area={area} onChange={onChange} onArchived={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Trocar ícone, cor ou imagem' }))
  expect(screen.queryByRole('button', { name: 'Pronto' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Verde' }))
  await waitFor(() => expect(onChange).toHaveBeenCalled())
  expect(mocks.api).toHaveBeenCalledWith('/workspaces/1', 'PATCH', { color: '#2e7d32' })
  fireEvent.mouseDown(document.body)
  expect(screen.queryByRole('group', { name: 'Ícone e cor' })).toBeNull()
})

test('marcar uma área inclui a pessoa na hora, e a pública fica travada', async () => {
  mocks.api.mockResolvedValue([{ id: 1, name: 'Dados', public: false, member: false }, { id: 2, name: 'Aberta', public: true, member: false }])
  render(<PersonAreas person={me} onClose={vi.fn()} onChange={vi.fn()} />)
  const open = await screen.findByRole('switch', { name: 'Aberta' }) as HTMLInputElement
  expect(open.checked && open.disabled).toBe(true)
  fireEvent.click(screen.getByRole('switch', { name: 'Dados' }))
  await waitFor(() => expect(mocks.api).toHaveBeenCalledWith('/workspaces/1/members', 'POST', { user_id: 1 }))
})

test('adicionar pessoa cria a conta e já inclui na área escolhida', async () => {
  mocks.api.mockImplementation(async (path: string, method?: string) => (path === '/users' && method === 'POST' ? { id: 9 } : []))
  const onClose = vi.fn()
  render(<AddPerson allAreas={[area]} canGroup={false} areas={[area]} areaId={1} manage onClose={onClose} onChange={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Caio' } })
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'caio@example.com' } })
  fireEvent.change(screen.getByLabelText('Senha inicial'), { target: { value: 'senha-de-teste-1' } })
  fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
  await waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(mocks.api).toHaveBeenCalledWith('/workspaces/1/members', 'POST', { user_id: 9 })
})

test('permissões na área não mostram as do sistema, e as gerais não mostram as da área', async () => {
  const items = [{ key: 'tarefa.criar', label: 'Criar tarefas', description: '', scope: 'area' }, { key: 'areas.criar', label: 'Criar áreas', description: '', scope: 'system' }]
  mocks.api.mockImplementation(async (path: string) => (path === '/permissions/catalog' ? { items } : { direct: [], inherited: [] }))
  const view = render(<PermissionsModal kind="user" id={2} name="Beto" area={area} access={access} onClose={vi.fn()} onSaved={vi.fn()} />)
  expect(await screen.findByRole('switch', { name: 'Criar tarefas' })).toBeTruthy()
  expect(screen.queryByRole('switch', { name: 'Criar áreas' })).toBeNull()
  view.unmount()
  render(<PermissionsModal kind="user" id={2} name="Beto" access={access} onClose={vi.fn()} onSaved={vi.fn()} />)
  expect(await screen.findByRole('switch', { name: 'Criar áreas' })).toBeTruthy()
  expect(screen.queryByRole('switch', { name: 'Criar tarefas' })).toBeNull()
})

test('com grupo, a conta nova entra só nele, sem acesso direto à área', async () => {
  const group = { id: 7, name: 'Analistas', is_default: false, members: [], areas: [1] }
  mocks.api.mockImplementation((path: string, method?: string) =>
    Promise.resolve(path === '/groups' ? [group] : path === '/users' && method === 'POST' ? { id: 9 } : []))
  render(<AddPerson areas={[area]} areaId={1} allAreas={[area]} canGroup manage onClose={vi.fn()} onChange={vi.fn()} />)
  fireEvent.change(await screen.findByRole('combobox', { name: /^Grupo/ }), { target: { value: '7' } })
  expect(screen.getByText(/entra em: Dados/)).toBeTruthy()
  fireEvent.change(screen.getByRole('textbox', { name: 'Nome' }), { target: { value: 'Carla' } })
  fireEvent.change(screen.getByRole('textbox', { name: 'E-mail' }), { target: { value: 'carla@example.com' } })
  fireEvent.change(screen.getByLabelText('Senha inicial'), { target: { value: 'exemplo-de-teste' } })
  fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
  await waitFor(() => expect(mocks.api).toHaveBeenCalledWith('/groups/7/members/9', 'PUT'))
  expect(mocks.api).not.toHaveBeenCalledWith('/workspaces/1/members', 'POST', expect.anything())
})
