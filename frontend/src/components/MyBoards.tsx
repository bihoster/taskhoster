import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { can } from '../access.ts'
import { api, type Access, type Folder, type Project, type Situation, type Workspace } from '../api.ts'
import { duration, plain } from '../format.ts'
import { readStars, toggleStar } from '../stars.ts'
import { SITUATIONS, situationName, situationOf, standing } from '../situation.ts'
import AboutBoard from './AboutBoard.tsx'
import BoardAccess from './BoardAccess.tsx'
import ConfirmDialog from './ConfirmDialog.tsx'
import ConvertBoard from './ConvertBoard.tsx'
import DeleteBoard from './DeleteBoard.tsx'
import Icon from './Icon.tsx'
import KebabMenu from './KebabMenu.tsx'
import MoveBoard from './MoveBoard.tsx'
import NameModal from './NameModal.tsx'
import NewItem, { type NewStart } from './NewItem.tsx'
import ProjectColumns from './ProjectColumns.tsx'
import Responsibles from './Responsibles.tsx'

type Props = {
  areas: Workspace[]; access: Access; onOpen: (areaId: number, projectId: number) => void; search?: boolean
  /** Na tela Quadros: o menu de cada quadro abre o Sobre e as permissões sem precisar entrar nele */
  share?: { me: number; onAreas: () => unknown }
}

const CLOSED_KEY = 'closed-folders'
const VIEW_KEY = 'projects-view'
const day = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/')
const readClosed = (): number[] => {
  try { return JSON.parse(localStorage.getItem(CLOSED_KEY) ?? '[]') as number[] } catch { return [] }
}

/** Os quadros de todas as areas da pessoa, em blocos e por pasta, com os marcados com estrela primeiro. */
export default function MyBoards({ areas, access, onOpen, search, share }: Props) {
  const [boards, setBoards] = useState<Record<number, Project[]>>({})
  const [folders, setFolders] = useState<Record<number, Folder[]>>({})
  const [collapsed, setCollapsed] = useState(readClosed)
  const [creatingIn, setCreatingIn] = useState<number>()
  const [naming, setNaming] = useState<{ areaId: number; folder: Folder }>()
  const [folderAccess, setFolderAccess] = useState<{ area: Workspace; folder: Folder }>()
  const [droppingFolder, setDroppingFolder] = useState<{ areaId: number; folder: Folder }>()
  const [moving, setMoving] = useState<{ area: Workspace; board: Project }>()
  const [view, setView] = useState(() => (localStorage.getItem(VIEW_KEY) === 'blocks' ? 'blocks' : 'list'))
  // Vazio: todas as pastas. 'loose': só os sem pasta
  const [only, setOnly] = useState('')
  // Vazio: todas, menos os encerrados
  const [situation, setSituation] = useState('')
  // Vazio: qualquer um. 'free': sem responsavel. Numero: a pessoa
  const [who, setWho] = useState('')
  const [asking, setAsking] = useState<{ area: Workspace; board: Project; action: 'assume' | 'close' }>()
  const [caring, setCaring] = useState<{ area: Workspace; id: number }>()
  const [error, setError] = useState('')
  const [creating, setCreating] = useState<number>()
  const [adding, setAdding] = useState<NewStart>()
  const [converting, setConverting] = useState<{ area: Workspace; board: Project }>()
  const [stars, setStars] = useState(readStars)
  const [query, setQuery] = useState('')
  const [sharing, setSharing] = useState<{ area: Workspace; board: Project }>()
  const [about, setAbout] = useState<{ area: Workspace; board: Project }>()
  // Quadros restritos que o administrador nao ve: so o nome, para poder se incluir
  const [closed, setClosed] = useState<{ areaId: number; id: number; name: string; folder?: boolean }[]>([])
  const admin = can(access, 'sistema.administrar')
  const ids = areas.map((a) => a.id).join()

  const load = useCallback(async () => {
    const found = await Promise.all(ids.split(',').filter(Boolean).map(async (id) => [Number(id), await api<Project[]>(`/workspaces/${id}/projects`)] as const))
    setBoards(Object.fromEntries(found))
    const grouped = await Promise.all(found.map(async ([areaId]) => [areaId, await api<Folder[]>(`/workspaces/${areaId}/folders`)] as const))
    setFolders(Object.fromEntries(grouped))
    if (!admin) return
    // Quem so tem a permissao de sistema, sem ser administrador, recebe recusa: a secao fica de fora
    const hidden = await Promise.all(found.flatMap(([areaId]) => ([false, true] as const).map((folder) =>
      api<{ id: number; name: string }[]>(`/workspaces/${areaId}/restricted-${folder ? 'folders' : 'boards'}`)
        .then((list) => list.map((b) => ({ ...b, areaId, folder }))).catch(() => []))))
    setClosed(hidden.flat())
  }, [ids, admin])
  useEffect(() => { load().catch((e: Error) => setError(e.message)) }, [load])

  if (!areas.length) return null
  // Filtros da tela Projetos; na troca de quadro vale so a busca
  const fits = (p: Project) => !share || ((situation ? situationOf(p) === situation : situationOf(p) !== 'encerrado')
    && (!who || (who === 'free' ? !p.responsibles?.length : !!p.responsibles?.some((r) => r.id === Number(who)))))
  const found = (area: Workspace) => (boards[area.id] ?? []).filter((p) => plain(p.name).includes(plain(query.trim())) && fits(p))
  const everyone = [...new Map(Object.values(boards).flat().flatMap((p) => p.responsibles ?? []).map((r) => [r.id, r])).values()]
    .sort((a, b) => a.name.localeCompare(b.name))
  const starred = areas.flatMap((area) => found(area).filter((p) => stars.includes(p.id)).map((p) => ({ area, p })))

  function toggleFolder(id: number) {
    const next = collapsed.includes(id) ? collapsed.filter((other) => other !== id) : [...collapsed, id]
    setCollapsed(next)
    localStorage.setItem(CLOSED_KEY, JSON.stringify(next))
  }

  async function join(areaId: number, id: number, folder?: boolean) {
    setError('')
    try {
      await api(`/workspaces/${areaId}/restricted-${folder ? 'folders' : 'boards'}/${id}/join`, 'POST')
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function changeBoard(change: { name?: string; description?: string }) {
    const { area, board } = about!
    await api(`/workspaces/${area.id}/projects/${board.id}`, 'PATCH', change)
    setAbout((now) => now && { ...now, board: { ...now.board, ...change } })
    await load()
  }

  const [leaving, setLeaving] = useState<{ area: Workspace; board: Project; action: 'archive' | 'delete' }>()
  const manages = (area: Workspace, p: Project) => p.manage ?? can(access, 'area.configurar', area.id)

  async function act(area: Workspace, p: Project, call: 'assume' | 'release' | Situation) {
    setError('')
    const path = `/workspaces/${area.id}/projects/${p.id}`
    try {
      if (call === 'assume') await api(`${path}/assume`, 'POST')
      else if (call === 'release') await api(`${path}/responsibles/${share!.me}`, 'DELETE')
      else await api(`${path}/situation`, 'PUT', { situation: call })
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  // Vale para o arraste e para o menu: ir para Em andamento sem ninguem cuidando pergunta se a pessoa assume
  function move(area: Workspace, p: Project, to: Situation) {
    const state = standing(p, share!.me, manages(area, p))
    if (to === 'andamento' && state.canAssume) return setAsking({ area, board: p, action: 'assume' })
    if (!state.inCharge) {
      return setError(state.free ? 'Você não pode mudar este projeto.' : `O projeto está com ${state.people.map((r) => r.name).join(', ')}.`)
    }
    if (to === 'encerrado') return setAsking({ area, board: p, action: 'close' })
    void act(area, p, to)
  }

  const lifecycle = (area: Workspace, p: Project, close: () => void) => {
    const state = standing(p, share!.me, manages(area, p))
    const now = situationOf(p)
    const item = (icon: string, label: string, run: () => void, divided = false) => (
      <button type="button" key={label} className={divided ? 'divided' : undefined} onClick={() => { close(); run() }}>
        <Icon name={icon} size={18} />{label}
      </button>
    )
    return (
      <>
        {state.canAssume && item('front_hand', 'Assumir', () => void act(area, p, 'assume'), true)}
        {state.mine && item('logout', 'Liberar', () => void act(area, p, 'release'), true)}
        {state.inCharge && (
          <>
            {(now === 'andamento' || now === 'manutencao') && item('pause_circle', 'Pausar', () => void act(area, p, 'pausado'))}
            {(now === 'pausado' || now === 'planejado') && !state.free && item('play_circle', now === 'pausado' ? 'Retomar' : 'Iniciar', () => void act(area, p, 'andamento'))}
            {now === 'andamento' && item('task_alt', 'Entregar', () => void act(area, p, 'manutencao'))}
            {now === 'encerrado'
              ? item('restart_alt', 'Reabrir', () => void act(area, p, 'andamento'))
              : item('cancel', 'Encerrar', () => setAsking({ area, board: p, action: 'close' }))}
            {item('group', 'Responsáveis', () => setCaring({ area, id: p.id }))}
          </>
        )}
      </>
    )
  }

  const who_of = (p: Project) => p.responsibles?.length
    ? <span className="project-people" title={p.responsibles.map((r) => r.name).join(', ')}>{p.responsibles.map((r) => r.name.split(' ')[0]).join(', ')}</span>
    : <span className="muted">Livre</span>

  const menuOf = (area: Workspace, p: Project) => {
    const canShare = can(access, 'area.participantes', area.id) || manages(area, p)
    const organize = p.keys ? p.keys.includes('projeto.criar') : can(access, 'projeto.criar', area.id)
    return (
      <KebabMenu floating>
        {(close) => (
          <>
            <button type="button" onClick={() => { close(); onOpen(area.id, p.id) }}><Icon name="open_in_new" size={18} />Abrir quadro</button>
            <button type="button" onClick={() => { close(); setAbout({ area, board: p }) }}><Icon name="info" size={18} />Sobre o quadro</button>
                  {share && lifecycle(area, p, close)}
            {canShare && <button type="button" onClick={() => { close(); setSharing({ area, board: p }) }}><Icon name="person_add" size={18} />Gerenciar usuários</button>}
            {manages(area, p) && <button type="button" onClick={() => { close(); setMoving({ area, board: p }) }}><Icon name="drive_file_move" size={18} />Mover para pasta</button>}
            {share && admin && <button type="button" onClick={() => { close(); setConverting({ area, board: p }) }}><Icon name="account_tree" size={18} />Converter em projetos</button>}
            {organize && <button type="button" className="divided" onClick={() => { close(); setLeaving({ area, board: p, action: 'archive' }) }}><Icon name="inventory_2" size={18} />Arquivar quadro</button>}
            {manages(area, p) && <button type="button" className="danger" onClick={() => { close(); setLeaving({ area, board: p, action: 'delete' }) }}><Icon name="delete_forever" size={18} />Apagar quadro</button>}
          </>
        )}
      </KebabMenu>
    )
  }

  const star = (p: Project, extra: string) => {
    const on = stars.includes(p.id)
    return (
      <button type="button" className={`${extra}${on ? ' on' : ''}`} aria-pressed={on} title={on ? 'Tirar a estrela' : 'Marcar com estrela'}
        aria-label={`Estrela em ${p.name}`} onClick={() => setStars(toggleStar(p.id))}><Icon name="star" size={18} /></button>
    )
  }

  const tile = (area: Workspace, p: Project) => (
    <div key={p.id} className="home-tile-box">
      <button type="button" className="home-tile" style={area.color ? { '--tile': area.color } as object : undefined} onClick={() => onOpen(area.id, p.id)}>
        <span>{p.restricted && <Icon name="lock" size={14} />} {p.name}</span>
        <small>{p.tasks === 1 ? '1 tarefa' : `${p.tasks ?? 0} tarefas`}</small>
      </button>
      {star(p, `home-star${share ? ' beside-menu' : ''}`)}
      {share && <div className="home-menu" role="group" aria-label={`Opções de ${p.name}`}>{menuOf(area, p)}</div>}
    </div>
  )

  const row = (area: Workspace, p: Project, where?: string) => (
    <li key={p.id} className="project-row">
      {star(p, 'project-star')}
      <button type="button" className="project-name" onClick={() => onOpen(area.id, p.id)}>
        {p.restricted && <Icon name="lock" size={14} />} {p.name}{where && <small>{where}</small>}
      </button>
      <span className={`project-situation ${situationOf(p)}`}>{situationName(situationOf(p))}</span>
      {who_of(p)}
      <span>{p.open === 1 ? '1 aberta' : `${p.open ?? 0} abertas`}</span>
      <span className={p.overdue ? 'project-late' : 'muted'}>{p.overdue ? (p.overdue === 1 ? '1 atrasada' : `${p.overdue} atrasadas`) : ''}</span>
      <span className="muted">{p.next_due ? day(p.next_due) : ''}</span>
      <span className="muted" title="Tempo trabalhado">{p.seconds ? duration(p.seconds) : ''}</span>
      <div role="group" aria-label={`Opções de ${p.name}`}>{menuOf(area, p)}</div>
    </li>
  )

  // Na tela Projetos vale a escolha entre lista e blocos; na troca de quadro, sempre blocos
  const asList = !!share && view === 'list'
  const items = (area: Workspace, projects: Project[], create: ReactNode) => asList
    ? <ul className="project-list">{projects.map((p) => row(area, p))}{create && <li>{create}</li>}</ul>
    : <div className="home-tiles">{projects.map((p) => tile(area, p))}{create}</div>
  const where = (area: Workspace, p: Project) => (folders[area.id] ?? []).find((f) => f.id === p.folder_id)?.name

  const columns = !!share && view === 'blocks'
  const cards = areas.flatMap((area) => found(area)
    .filter((p) => !only || (only === 'loose' ? !(folders[area.id] ?? []).some((f) => f.id === p.folder_id) : String(p.folder_id) === only))
    .map((p) => ({
      id: p.id, project: p, area,
      content: (
        <>
          <div className="project-card-top">
            {star(p, 'project-star')}
            <button type="button" className="project-name" onClick={() => onOpen(area.id, p.id)}>{p.restricted && <Icon name="lock" size={14} />} {p.name}</button>
            <div role="group" aria-label={`Opções de ${p.name}`}>{menuOf(area, p)}</div>
          </div>
          <small className="muted">{[areas.length > 1 ? area.name : '', where(area, p)].filter(Boolean).join(' / ') || 'Sem pasta'}</small>
          <div className="project-card-foot">
            {who_of(p)}
            <span>{p.open === 1 ? '1 aberta' : `${p.open ?? 0} abertas`}</span>
            {!!p.overdue && <span className="project-late">{p.overdue === 1 ? '1 atrasada' : `${p.overdue} atrasadas`}</span>}
            {!!p.seconds && <span className="muted" title="Tempo trabalhado">{duration(p.seconds)}</span>}
          </div>
        </>
      ),
    })))

  // Onde a pessoa pode criar; o botão do topo já abre na pasta escolhida no filtro
  const open = areas.filter((a) => can(access, 'quadro.criar', a.id))
  const addNew = () => {
    const folderId = only && only !== 'loose' ? Number(only) : undefined
    const area = open.find((a) => (folders[a.id] ?? []).some((f) => f.id === folderId)) ?? open[0]
    setAdding({ areaId: area.id, folderId })
  }

  function choose(next: string) {
    setView(next)
    localStorage.setItem(VIEW_KEY, next)
  }

  return (
    <section className="home-boards" aria-label="Seus quadros">
      {!share && <h2>Seus quadros</h2>}
      <div className="project-tools">
        {search && <input className="input home-search" type="search" autoFocus aria-label="Buscar quadro" placeholder={share ? 'Buscar projeto' : 'Buscar quadro'} value={query} onChange={(e) => setQuery(e.target.value)} />}
        {share && (
          <>
            <select className="input" aria-label="Filtrar por pasta" value={only} onChange={(e) => setOnly(e.target.value)}>
              <option value="">Todas as pastas</option>
              {areas.flatMap((area) => (folders[area.id] ?? []).map((f) => <option key={f.id} value={f.id}>{f.name}</option>))}
              <option value="loose">Sem pasta</option>
            </select>
            <select className="input" aria-label="Filtrar por situação" value={situation} onChange={(e) => setSituation(e.target.value)}>
              <option value="">Todas, menos encerrados</option>
              {SITUATIONS.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
            </select>
            <select className="input" aria-label="Filtrar por responsável" value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Qualquer responsável</option>
              <option value={share.me}>Meus projetos</option>
              <option value="free">Livres</option>
              {everyone.filter((r) => r.id !== share.me).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            {open.length > 0 && <button type="button" className="btn btn-primary btn-sm project-add" onClick={addNew}><Icon name="add" size={16} />Novo</button>}
            <div className="project-views" role="group" aria-label="Modo de ver">
              {([['list', 'Lista', 'view_list'], ['blocks', 'Quadros', 'grid_view']] as const).map(([key, label, icon]) => (
                <button key={key} type="button" aria-pressed={view === key} onClick={() => choose(key)}><Icon name={icon} size={16} />{label}</button>
              ))}
            </div>
          </>
        )}
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {starred.length > 0 && !only && !columns && (
        <div>
          <h3>{share ? 'Favoritos' : 'Com estrela'}</h3>
          {asList
            ? <ul className="project-list">{starred.map(({ area, p }) => row(area, p, where(area, p)))}</ul>
            : <div className="home-tiles">{starred.map(({ area, p }) => tile(area, p))}</div>}
        </div>
      )}
      {columns && (
        <ProjectColumns cards={cards} closed={situation === 'encerrado'} onMove={(card, to) => {
          const moved = cards.find((other) => other.id === card.id)!
          move(moved.area, moved.project, to)
        }} />
      )}
      {!columns && areas.map((area) => {
        const creates = can(access, 'quadro.criar', area.id) && !query
        const groups = folders[area.id] ?? []
        // Na tela Projetos cria-se pelo botão Novo; na troca de quadro segue o bloco de criar
        const newBoard = (folderId?: number) => !share && (
          <button type="button" className={asList ? 'project-new' : 'home-tile new'} onClick={() => { setCreatingIn(folderId); setCreating(area.id) }}>Criar novo quadro</button>
        )
        // Quem ve um quadro mas nao a pasta dele continua achando o quadro entre os soltos
        const loose = found(area).filter((p) => !groups.some((f) => f.id === p.folder_id))
        return (
          <div key={area.id}>
            <h3>{area.name}</h3>
            {groups.filter((f) => !only || String(f.id) === only).map((folder) => {
              const inside = found(area).filter((p) => p.folder_id === folder.id)
              const shown = !!query || !collapsed.includes(folder.id)
              if (query && !inside.length) return null
              return (
                <section key={folder.id} className="home-folder" aria-label={`Pasta ${folder.name}`}>
                  <header>
                    <button type="button" className="home-folder-name" aria-expanded={shown} onClick={() => toggleFolder(folder.id)}>
                      <Icon name={shown ? 'expand_more' : 'chevron_right'} size={18} />
                      <Icon name={folder.restricted ? 'folder_managed' : 'folder'} size={18} />
                      {folder.name}<small>{inside.length === 1 ? '1 projeto' : `${inside.length} projetos`}</small>
                      {folder.restricted && <Icon name="lock" size={14} />}
                    </button>
                    {share && creates && (
                      <button type="button" className="folder-add" title={`Novo projeto em ${folder.name}`} aria-label={`Novo projeto em ${folder.name}`}
                        onClick={() => setAdding({ areaId: area.id, folderId: folder.id })}><Icon name="add" size={18} /></button>
                    )}
                    {share && folder.manage && (
                      <div role="group" aria-label={`Opções da pasta ${folder.name}`}>
                        <KebabMenu floating>
                          {(close) => (
                            <>
                              <button type="button" onClick={() => { close(); setFolderAccess({ area, folder }) }}><Icon name="person_add" size={18} />Gerenciar usuários</button>
                              <button type="button" onClick={() => { close(); setNaming({ areaId: area.id, folder }) }}><Icon name="edit" size={18} />Renomear pasta</button>
                              <button type="button" className="danger" onClick={() => { close(); setDroppingFolder({ areaId: area.id, folder }) }}><Icon name="delete_forever" size={18} />Apagar pasta</button>
                            </>
                          )}
                        </KebabMenu>
                      </div>
                    )}
                  </header>
                  {shown && (share && !inside.length ? <p className="muted folder-empty">Nenhum projeto nesta pasta.</p> : items(area, inside, creates && newBoard(folder.id)))}
                </section>
              )
            })}
            {(!only || only === 'loose') && (
              <>
                {groups.length > 0 && (loose.length > 0 || (!share && !query)) && <h4>Sem pasta</h4>}
                {(!share || loose.length > 0) && items(area, loose, creates && newBoard())}
              </>
            )}
          </div>
        )
      })}
      {closed.length > 0 && !query && (
        <div className="home-closed">
          <h3>Restritos sem você</h3>
          <p className="muted">Só o nome aparece, porque você é administrador. Incluir-se fica registrado na auditoria.</p>
          <ul>
            {closed.map((b) => (
              <li key={`${b.folder ? 'f' : 'b'}${b.id}`}>
                <Icon name={b.folder ? 'folder' : 'lock'} size={16} /><span>{b.name}<small className="muted"> {areas.find((a) => a.id === b.areaId)?.name}</small></span>
                <button type="button" className="btn btn-secondary btn-sm" aria-label={`Incluir-me em ${b.name}`} onClick={() => void join(b.areaId, b.id, b.folder)}>Incluir-me</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {about && (
        <AboutBoard key={about.board.id} project={about.board} area={about.area.name}
          canEdit={about.board.keys ? about.board.keys.includes('projeto.criar') : can(access, 'projeto.criar', about.area.id)}
          onClose={() => setAbout(undefined)} onSave={changeBoard} />
      )}
      {sharing && share && (
        <BoardAccess areaId={sharing.area.id} projectId={sharing.board.id} name={sharing.board.name} me={share.me} isPublic={!!sharing.area.public}
          invite={can(access, 'area.participantes', sharing.area.id)} manage={manages(sharing.area, sharing.board)}
          onClose={() => setSharing(undefined)} onChange={async () => { await share.onAreas(); await load() }} />
      )}
      {folderAccess && share && (
        <BoardAccess folder areaId={folderAccess.area.id} projectId={folderAccess.folder.id} name={folderAccess.folder.name} me={share.me}
          isPublic={!!folderAccess.area.public} invite={can(access, 'area.participantes', folderAccess.area.id)} manage
          onClose={() => setFolderAccess(undefined)} onChange={async () => { await share.onAreas(); await load() }} />
      )}
      {moving && (
        <MoveBoard name={moving.board.name} folders={folders[moving.area.id] ?? []} current={moving.board.folder_id ?? null}
          onClose={() => setMoving(undefined)}
          onMove={async (folderId) => { await api(`/workspaces/${moving.area.id}/projects/${moving.board.id}/folder`, 'PUT', { folder_id: folderId }); await load() }} />
      )}
      {naming && (
        <NameModal title={'Renomear pasta'} label="Nome" maxLength={60} initial={naming.folder.name} onClose={() => setNaming(undefined)}
          onSave={async (name) => {
            await api(`/workspaces/${naming.areaId}/folders/${naming.folder.id}`, 'PATCH', { name })
            await load()
          }} />
      )}
      {droppingFolder && (
        <ConfirmDialog title="Apagar pasta" confirmLabel="Apagar" onCancel={() => setDroppingFolder(undefined)}
          message={`Apagar a pasta "${droppingFolder.folder.name}"? Só dá para apagar pasta sem projetos, e as permissões dela deixam de valer.`}
          onConfirm={() => {
            const { areaId, folder } = droppingFolder
            setDroppingFolder(undefined)
            setError('')
            api(`/workspaces/${areaId}/folders/${folder.id}`, 'DELETE').then(load).catch((e: Error) => setError(e.message))
          }} />
      )}
      {asking?.action === 'assume' && (
        <ConfirmDialog safe title="Assumir projeto" confirmLabel="Assumir" onCancel={() => setAsking(undefined)}
          message={`Assumir o projeto "${asking.board.name}"? Você vira responsável, e ele vai para Em andamento.`}
          onConfirm={() => { const { area, board } = asking; setAsking(undefined); void act(area, board, 'assume') }} />
      )}
      {asking?.action === 'close' && (
        <ConfirmDialog title="Encerrar projeto" confirmLabel="Encerrar" onCancel={() => setAsking(undefined)}
          message={`Encerrar o projeto "${asking.board.name}"? Ele sai do painel e não recebe tarefas. Dá para reabrir pelo filtro Encerrado.`}
          onConfirm={() => { const { area, board } = asking; setAsking(undefined); void act(area, board, 'encerrado') }} />
      )}
      {caring && share && (() => {
        const project = boards[caring.area.id]?.find((p) => p.id === caring.id)
        return project && (
          <Responsibles areaId={caring.area.id} project={project} me={share.me} boss={standing(project, share.me, manages(caring.area, project)).boss}
            onClose={() => setCaring(undefined)} onChange={load} />
        )
      })()}
      {leaving?.action === 'archive' && (
        <ConfirmDialog title="Arquivar quadro" confirmLabel="Arquivar" onCancel={() => setLeaving(undefined)}
          message={`Arquivar o quadro "${leaving.board.name}"? Ele e os cartões somem das telas. Nada é apagado, e dá para restaurar.`}
          onConfirm={() => {
            const { area, board } = leaving
            setLeaving(undefined)
            api(`/workspaces/${area.id}/projects/${board.id}`, 'PATCH', { archived: true }).then(load).catch((e: Error) => setError(e.message))
          }} />
      )}
      {leaving?.action === 'delete' && (
        <DeleteBoard name={leaving.board.name} onClose={() => setLeaving(undefined)}
          onDelete={async () => { await api(`/workspaces/${leaving.area.id}/projects/${leaving.board.id}`, 'DELETE'); await load() }} />
      )}
      {adding && share && (
        <NewItem areas={open} folders={folders} start={adding} onClose={() => setAdding(undefined)} onProject={onOpen} onFolder={load} />
      )}
      {converting && (
        <ConvertBoard path={`/workspaces/${converting.area.id}/projects/${converting.board.id}/conversion`} name={converting.board.name}
          onClose={() => setConverting(undefined)} onDone={load} />
      )}
      {creating !== undefined && (
        <NameModal title="Novo quadro" label="Nome" maxLength={60} onClose={() => setCreating(undefined)}
          onSave={async (name) => {
            const created = await api<Project>(`/workspaces/${creating}/projects`, 'POST', { name, folder_id: creatingIn ?? null })
            onOpen(creating, created.id)
          }} />
      )}
    </section>
  )
}
