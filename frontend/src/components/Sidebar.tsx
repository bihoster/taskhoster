import { can, canSomewhere } from '../access.ts'
import type { Access, Workspace } from '../api.ts'
import AreaSwitcher from './AreaSwitcher.tsx'
import Icon from './Icon.tsx'

export type Page = 'board' | 'mine' | 'reports' | 'people' | 'areas' | 'audit' | 'admin' | 'account'

type Props = {
  page: Page
  access: Access
  areas: Workspace[]
  areaId: number | undefined
  onArea: (id: number) => void
  onNewArea: () => void
  onAreaSettings: () => void
  onPage: (page: Page) => void
}

export default function Sidebar({ page, access, areas, areaId, onArea, onNewArea, onAreaSettings, onPage }: Props) {
  const modules: { show: boolean; page: Page; icon: string; label: string }[] = [
    { show: true, page: 'board', icon: 'view_kanban', label: 'Quadro' },
    { show: true, page: 'mine', icon: 'task_alt', label: 'Minhas tarefas' },
    { show: areas.length > 0, page: 'reports', icon: 'bar_chart', label: 'Relatórios' },
    { show: can(access, 'usuarios.gerenciar') || can(access, 'permissoes.editar'), page: 'people', icon: 'group', label: 'Gerenciar usuários' },
    { show: can(access, 'areas.criar') || canSomewhere(access, 'area.participantes') || canSomewhere(access, 'area.configurar'), page: 'areas', icon: 'folder_copy', label: 'Áreas de trabalho' },
    { show: canSomewhere(access, 'auditoria.ver') || can(access, 'auditoria.ver-tudo'), page: 'audit', icon: 'fact_check', label: 'Auditoria' },
    { show: can(access, 'sistema.administrar'), page: 'admin', icon: 'admin_panel_settings', label: 'Administração' },
  ]
  return (
    <aside className="sidebar">
      <div className="sidebar-scroll">
        {(areas.length > 0 || can(access, 'areas.criar')) && (
          <div className="sidebar-section">
            <AreaSwitcher areas={areas} areaId={areaId} onArea={onArea} onCreate={can(access, 'areas.criar') ? onNewArea : undefined}
              onSettings={areaId !== undefined && (can(access, 'area.configurar', areaId) || can(access, 'area.participantes', areaId)) ? onAreaSettings : undefined} />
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
