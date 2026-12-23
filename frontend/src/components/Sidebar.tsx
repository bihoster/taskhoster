import type { Workspace } from '../api.ts'

export type Page = 'board' | 'people' | 'areas' | 'audit'

type Props = {
  page: Page
  isAdmin: boolean
  areas: Workspace[]
  areaId: number | undefined
  onArea: (id: number) => void
  onPage: (page: Page) => void
}

export default function Sidebar({ page, isAdmin, areas, areaId, onArea, onPage }: Props) {
  return (
    <aside className="sidebar">
      <p className="brand">taskhoster</p>
      {areas.length > 0 && (
        <label>
          Área de trabalho
          <select value={areaId} onChange={(e) => onArea(Number(e.target.value))}>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
      )}
      <p className="section">Menu</p>
      <button className={page === 'board' ? 'item active' : 'item'} onClick={() => onPage('board')}>Quadro</button>
      <span className="item soon">Minhas tarefas</span>
      <button className={page === 'audit' ? 'item active' : 'item'} onClick={() => onPage('audit')}>Auditoria</button>
      {isAdmin && (
        <button className={page === 'people' ? 'item active' : 'item'} onClick={() => onPage('people')}>Pessoas</button>
      )}
      {isAdmin && (
        <button className={page === 'areas' ? 'item active' : 'item'} onClick={() => onPage('areas')}>Áreas</button>
      )}
      <p className="note">Em desenvolvimento.</p>
    </aside>
  )
}
