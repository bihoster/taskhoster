import type { Workspace } from '../api.ts'
import Icon from './Icon.tsx'

export type Page = 'board' | 'people' | 'areas' | 'audit' | 'account'

type Props = {
  page: Page
  isAdmin: boolean
  areas: Workspace[]
  areaId: number | undefined
  onArea: (id: number) => void
  onPage: (page: Page) => void
}

export default function Sidebar({ page, isAdmin, areas, areaId, onArea, onPage }: Props) {
  const modules: { show: boolean; page: Page; icon: string; label: string }[] = [
    { show: true, page: 'board', icon: 'view_kanban', label: 'Quadro' },
    { show: isAdmin, page: 'people', icon: 'group', label: 'Gerenciar usuários' },
    { show: isAdmin, page: 'areas', icon: 'folder_copy', label: 'Áreas de trabalho' },
    { show: true, page: 'audit', icon: 'fact_check', label: 'Auditoria' },
  ]
  return (
    <aside className="sidebar">
      <div className="sidebar-scroll">
        {areas.length > 0 && (
          <div className="sidebar-section">
            <label className="field">
              Área de trabalho
              <select className="input" value={areaId} onChange={(e) => onArea(Number(e.target.value))}>
                {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          </div>
        )}
        <div className="sidebar-section">
          {modules.filter((m) => m.show).map((m) => (
            <button key={m.page} className={`sidebar-home-link ${page === m.page ? 'sidebar-home-link-active' : ''}`}
              aria-current={page === m.page ? 'page' : undefined} onClick={() => onPage(m.page)}>
              <Icon name={m.icon} className="sidebar-home-icon" />
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <p className="sidebar-version">dev</p>
    </aside>
  )
}
