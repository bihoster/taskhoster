import { can, canSomewhere } from '../access.ts'
import type { Access, Workspace } from '../api.ts'
import Icon from './Icon.tsx'

export type Page = 'board' | 'people' | 'areas' | 'audit' | 'admin' | 'account'

type Props = {
  page: Page
  access: Access
  areas: Workspace[]
  areaId: number | undefined
  onArea: (id: number) => void
  onPage: (page: Page) => void
}

export default function Sidebar({ page, access, areas, areaId, onArea, onPage }: Props) {
  const modules: { show: boolean; page: Page; icon: string; label: string }[] = [
    { show: true, page: 'board', icon: 'view_kanban', label: 'Quadro' },
    { show: can(access, 'usuarios.gerenciar') || can(access, 'permissoes.editar'), page: 'people', icon: 'group', label: 'Gerenciar usuários' },
    { show: can(access, 'areas.criar') || canSomewhere(access, 'area.participantes'), page: 'areas', icon: 'folder_copy', label: 'Áreas de trabalho' },
    { show: canSomewhere(access, 'auditoria.ver') || can(access, 'auditoria.ver-tudo'), page: 'audit', icon: 'fact_check', label: 'Auditoria' },
    { show: can(access, 'sistema.administrar'), page: 'admin', icon: 'admin_panel_settings', label: 'Administração' },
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
      <p className="sidebar-version">{import.meta.env.VITE_APP_VERSION || 'dev'}</p>
    </aside>
  )
}
