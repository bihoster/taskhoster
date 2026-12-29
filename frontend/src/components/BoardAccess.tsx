import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api, type Group, type Person, type User } from '../api.ts'
import { useToast } from '../toast.ts'
import BoardKeys from './BoardKeys.tsx'
import ConfirmDialog from './ConfirmDialog.tsx'
import Icon from './Icon.tsx'
import LevelsHelp from './LevelsHelp.tsx'
import PeoplePicker from './PeoplePicker.tsx'
import UserAvatar from './UserAvatar.tsx'

const LEVELS = [
  { level: 1, name: 'Leitor', text: 'Só olha.' },
  { level: 2, name: 'Colaborador', text: 'Comenta e anexa.' },
  { level: 3, name: 'Editor', text: 'Também cria e move cartões.' },
  { level: 4, name: 'Gestor', text: 'Também cuida de colunas, automações, nome e acesso.' },
]
const HELP = [
  ...LEVELS,
  { name: 'Como na área', text: 'Sem nível próprio neste projeto: vale o que a pessoa pode na área.' },
  { name: 'Personalizar', text: 'Escolhe item por item, quando nenhum nível pronto serve.' },
]
const CUSTOM = 'custom'
const REMOVE = 'remove'

type Entry = { id: number; level: number; keys?: string[] }
type State = { base_level: number | null; users: Entry[]; groups: Entry[] }
type Current = State & { people: Person[]; all_groups: { id: number; name: string }[]; folder?: string | null }
type Undo = { text: string; run: () => Promise<unknown> }

type Props = {
  areaId: number; projectId: number; name: string; me: number
  /** O `projectId` é o de uma pasta: o acesso vale para os quadros dela */
  folder?: boolean
  /** Área pública: todos já participam */
  isPublic: boolean
  /** Pode pôr e tirar pessoas da área */
  invite: boolean
  /** Pode mudar o nível de cada um neste quadro */
  manage: boolean
  onClose: () => void; onChange: () => unknown
}

const stateOf = ({ base_level, users, groups }: State): State => ({ base_level, users, groups })

/** Gerenciar usuários do quadro, no formato do BIHoster: um campo para adicionar pessoas ou grupos e uma lista só,
 *  com a origem do acesso de cada um. Cada mudança vale na hora e dá para desfazer. Para ver um quadro é preciso
 *  participar da área, então adicionar por aqui inclui na área. */
export default function BoardAccess({ areaId, projectId, folder, name, me, isPublic, invite, manage, onClose, onChange }: Props) {
  const toast = useToast()
  const path = `/workspaces/${areaId}/${folder ? 'folders' : 'projects'}/${projectId}/access`
  const here = folder ? 'Nesta pasta' : 'Neste projeto'
  const [current, setCurrent] = useState<Current>()
  const [members, setMembers] = useState<User[]>([])
  const [names, setNames] = useState<Person[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [customOpen, setCustomOpen] = useState('')
  const [undo, setUndo] = useState<Undo>()
  const [dropping, setDropping] = useState<{ id: number; name: string }>()
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const timer = useRef<number>(undefined)
  const fail = (e: unknown) => setError((e as Error).message)
  const open = invite && !isPublic

  const loadMembers = () => api<User[]>(`/workspaces/${areaId}/members`).then(setMembers).catch(fail)
  const loadAccess = () => api<Current>(path).then(setCurrent).catch(fail)
  // Os grupos do sistema, cada um dizendo em que áreas entra
  const loadGroups = () => api<Group[]>(`/workspaces/${areaId}/groups`).then(setGroups).catch(fail)

  useEffect(() => {
    loadMembers()
    if (open) {
      api<Person[]>('/users/names').then(setNames).catch(fail)
      loadGroups()
    }
    if (manage) loadAccess()
    return () => window.clearTimeout(timer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaId, projectId, open, manage])

  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])

  async function run(calls: (() => Promise<unknown>)[], back?: Undo) {
    setError('')
    setBusy(true)
    window.clearTimeout(timer.current)
    setUndo(undefined)
    try {
      for (const call of calls) await call()
      await Promise.all([loadMembers(), manage ? loadAccess() : undefined, open ? loadGroups() : undefined])
      await onChange()
      if (back) {
        setUndo(back)
        timer.current = window.setTimeout(() => setUndo(undefined), 9000)
      }
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const addMember = (user_id: number) => () => api(`/workspaces/${areaId}/members`, 'POST', { user_id })
  const dropMember = (user_id: number) => () => api(`/workspaces/${areaId}/members/${user_id}`, 'DELETE')

  // Na lista de sugestões, o grupo vai com o número negativo para não se confundir com uma pessoa
  function include(ids: number[]) {
    const call = (id: number) => (id < 0 ? () => api(`/workspaces/${areaId}/groups/${-id}`, 'PUT') : addMember(id))
    const revert = ids.map((id) => (id < 0 ? () => api(`/workspaces/${areaId}/groups/${-id}`, 'DELETE') : dropMember(id)))
    const added = suggestions.find((s) => s.id === ids[0])
    void run(ids.map(call), {
      text: ids.length > 1 ? `${ids.length} agora têm acesso.` : `${added?.name} agora tem acesso.`,
      run: () => run(revert),
    })
  }

  function change(next: Partial<State>, text: string) {
    const before = stateOf(current!)
    void run([() => api(path, 'PUT', { ...before, ...next })], { text, run: () => run([() => api(path, 'PUT', before)]) })
  }

  async function leave() {
    setLeaving(false)
    try {
      await dropMember(me)()
      await onChange()
      toast('Você saiu da área.')
      onClose()
    } catch (e) {
      fail(e)
    }
  }

  const base = current?.base_level ?? null
  // O quadro que está numa pasta segue a pasta, e não a área
  const inherited = current?.folder ? 'Como na pasta' : 'Como na área'
  const fallback = base === null ? inherited : 'Igual ao restante'
  const inArea = groups.filter((g) => g.areas.includes(areaId))
  const suggestions = [
    ...names.filter((p) => !members.some((m) => m.id === p.id)),
    ...groups.filter((g) => !g.areas.includes(areaId))
      .map((g) => ({ id: -g.id, name: g.name, email: g.members.length === 1 ? 'Grupo, 1 pessoa' : `Grupo, ${g.members.length} pessoas` })),
  ]
  const entryOf = (list: Entry[] | undefined, id: number) => list?.find((e) => e.id === id)
  // Quem adiciona vê os grupos que estão na área, mais os que já têm nível no quadro; quem só cuida do quadro, todos
  const listed = open
    ? [...inArea, ...(current?.all_groups ?? []).filter((g) => entryOf(current?.groups, g.id) && !inArea.some((a) => a.id === g.id))]
    : current?.all_groups ?? []

  /** Uma linha: quem é, de onde vem o acesso e a lista com o nível. */
  function row({ rowKey, label, avatar, origin, kind, id, remove, locked }: {
    rowKey: string; label: string; avatar: ReactNode; origin: string; kind: 'users' | 'groups'; id: number
    remove?: { text: string; run: () => void }; locked?: boolean
  }) {
    const entry = entryOf(current?.[kind], id)
    const value = !entry ? '' : entry.keys ? CUSTOM : String(entry.level)
    const save = (next?: Entry) => change(
      { [kind]: [...current![kind].filter((e) => e.id !== id), ...(next ? [next] : [])] }, `Acesso de ${label} mudou.`)

    function select(chosen: string) {
      if (chosen === REMOVE) return remove!.run()
      if (chosen === CUSTOM) {
        setCustomOpen(rowKey)
        // Começa do que o nível atual já dá
        if (!entry?.keys) save({ id, level: 1, keys: [] })
        return
      }
      setCustomOpen('')
      save(chosen ? { id, level: Number(chosen) } : undefined)
    }

    return (
      <div key={rowKey} role="listitem">
        <div className="rpt-entry">
          {avatar}
          <div className="rpt-entry-text">
            <div className="rpt-entry-name">{label}{rowKey === `u${me}` && <span className="people-you">Você</span>}</div>
            <div className="rpt-entry-origin">{origin}</div>
          </div>
          <select className="input" aria-label={`Acesso de ${label}`} disabled={busy || (!(manage && current) && !remove)}
            value={value} onChange={(e) => select(e.target.value)}>
            <option value="">{manage && current ? fallback : 'Participa'}</option>
            {manage && current && !locked && (
              <>
                {/* Com um nível para o restante, um menor ou igual não muda nada, então nem aparece */}
                {LEVELS.filter((l) => l.level > (base ?? 0) || String(l.level) === value).map((l) => <option key={l.level} value={l.level}>{l.name}</option>)}
                <option value={CUSTOM}>{entry?.keys ? 'Personalizado' : 'Personalizar…'}</option>
              </>
            )}
            {locked && entry && <option value={value}>{LEVELS.find((l) => String(l.level) === value)?.name}</option>}
            {remove && <option value={REMOVE}>{remove.text}</option>}
          </select>
        </div>
        {entry?.keys && customOpen !== rowKey && (
          <button type="button" className="rpt-custom-link" onClick={() => setCustomOpen(rowKey)}>Ver itens marcados</button>
        )}
        {entry?.keys && customOpen === rowKey && !locked && (
          <BoardKeys label={`Itens de ${label}`} selected={entry.keys} busy={busy} onChange={(keys) => save({ id, level: 1, keys })} />
        )}
      </div>
    )
  }

  const where = (entry: Entry | undefined, groupNames?: string[]) =>
    entry ? here : base === 0 ? `Sem acesso a ${folder ? 'esta pasta' : 'este projeto'}` : groupNames?.length ? `Pelo grupo ${groupNames.join(', ')}`
      : current?.folder && base === null ? `Pela pasta ${current.folder}` : 'Pela área'

  return (
    <>
      <div className="rpt-drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside className="rpt-drawer" role="dialog" aria-modal="true" aria-label={`Gerenciar usuários ${folder ? 'da pasta' : 'do projeto'} ${name}`}>
        <header>
          <div>
            <h2>Gerenciar usuários <LevelsHelp levels={HELP} /></h2>
            <div className="rpt-sub">{folder ? `Pasta ${name}: vale para os projetos dela` : name}</div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" autoFocus aria-label="Fechar" title="Fechar" onClick={onClose}><Icon name="close" /></button>
        </header>

        <div className="rpt-drawer-body">
          {isPublic && <p className="muted">A área é pública: todos os usuários do task já participam dela.</p>}
          {open && <PeoplePicker people={suggestions} chosen={[]} onAdd={include} onRemove={() => undefined} placeholder="Adicionar pessoas ou grupos (nome ou e-mail)" />}

          {undo && (
            <div className="rpt-undo" role="status">
              <span>{undo.text}</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void undo.run()}>Desfazer</button>
            </div>
          )}
          {error && <p className="auth-error" role="alert">{error}</p>}

          <div role="list" aria-label="Quem tem acesso">
            {manage && current && (
              <div role="listitem">
                <div className="rpt-entry">
                  <span className="rpt-entry-icon"><Icon name="domain" size={18} /></span>
                  <div className="rpt-entry-text">
                    <div className="rpt-entry-name">Restante da área</div>
                    <div className="rpt-entry-origin">Quem não tem nível próprio aqui</div>
                  </div>
                  <select className="input" aria-label="Acesso do restante da área" disabled={busy} value={base ?? 'area'}
                    onChange={(e) => change({ base_level: e.target.value === 'area' ? null : Number(e.target.value) }, 'Acesso do restante da área mudou.')}>
                    <option value="area">{inherited}</option>
                    <option value={0}>Sem acesso</option>
                    {LEVELS.slice(0, 3).map((l) => <option key={l.level} value={l.level}>{l.name}</option>)}
                  </select>
                </div>
              </div>
            )}
            {listed.map((g) => row({
              rowKey: `g${g.id}`, label: g.name, kind: 'groups', id: g.id,
              avatar: <span className="rpt-entry-icon"><Icon name="group" size={18} /></span>,
              origin: `Grupo · ${where(entryOf(current?.groups, g.id))}`,
              remove: inArea.some((a) => a.id === g.id) ? { text: 'Remover da área', run: () => setDropping(g) } : undefined,
            }))}
            {members.map((p) => {
              const viaGroup = p.invited === false
              return row({
                rowKey: `u${p.id}`, label: p.name, kind: 'users', id: p.id, locked: p.id === me,
                avatar: <UserAvatar name={p.name} />,
                origin: `${p.email} · ${where(entryOf(current?.users, p.id), viaGroup ? p.via_groups : undefined)}`,
                remove: !open || viaGroup ? undefined : p.id === me
                  ? { text: 'Sair da área', run: () => setLeaving(true) }
                  : { text: 'Remover da área', run: () => void run([dropMember(p.id)], { text: `${p.name} saiu da área.`, run: () => run([addMember(p.id)]) }) },
              })
            })}
          </div>
        </div>
      </aside>

      {dropping && (
        <ConfirmDialog title="Tirar o grupo da área" confirmLabel="Tirar" onCancel={() => setDropping(undefined)}
          message={`Quem só entra na área pelo grupo ${dropping.name} perde o acesso, e as permissões do grupo nesta área são apagadas.`}
          onConfirm={() => {
            const group = dropping
            setDropping(undefined)
            void run([() => api(`/workspaces/${areaId}/groups/${group.id}`, 'DELETE')])
          }} />
      )}
      {leaving && (
        <ConfirmDialog title="Sair da área" confirmLabel="Sair" onConfirm={() => void leave()} onCancel={() => setLeaving(false)}
          message="Você deixa de ver esta área. Para voltar, alguém precisa incluir você de novo." />
      )}
    </>
  )
}
