import { can, canSomewhere } from '../access.ts'
import type { Access, Workspace } from '../api.ts'
import AreaSwitcher from './AreaSwitcher.tsx'
import Icon from './Icon.tsx'

export type Page = 'board' | 'mine' | 'boards' | 'reports' | 'people' | 'areas' | 'audit' | 'admin' | 'account'

type Props = {
  page: Page
  access: Access
  areas: Workspace[]
  areaId: number | undefined
  /** Escolhe a area e mostra os quadros dela */
  onArea: (id: number) => void
  onNewArea: () => void
  onAreaSettings: (id: number, tab: 'general' | 'people') => void
  onPage: (page: Page) => void
}

export default function Sidebar({ page, access, areas, areaId, onArea, onNewArea, onAreaSettings, onPage }: Props) {
  const main: { show: boolean; page: Page; icon: string; label: string }[] = [
    { show: true, page: 'mine', icon: 'home', label: 'Início' },
  ]
  const modules: typeof main = [
    { show: areas.length > 0, page: 'reports', icon: 'bar_chart', label: 'Relatórios' },
    { show: can(access, 'usuarios.gerenciar') || can(access, 'permissoes.editar'), page: 'people', icon: 'group', label: 'Gerenciar usuários' },
    { show: can(access, 'areas.criar') || canSomewhere(access, 'area.participantes') || canSomewhere(access, 'area.configurar'), page: 'areas', icon: 'folder_copy', label: 'Gerenciar áreas' },
    { show: canSomewhere(access, 'auditoria.ver') || can(access, 'auditoria.ver-tudo'), page: 'audit', icon: 'fact_check', label: 'Auditoria' },
    { show: can(access, 'sistema.administrar'), page: 'admin', icon: 'admin_panel_settings', label: 'Administração' },
  ]
  const links = (list: typeof main) => list.filter((m) => m.show).map((m) => (
    <button key={m.page} className={`sidebar-home-link ${page === m.page ? 'sidebar-home-link-active' : ''}`}
      aria-current={page === m.page ? 'page' : undefined} onClick={() => onPage(m.page)}>
      <Icon name={m.icon} className="sidebar-home-icon" />
      {m.label}
    </button>
  ))

  const sub = (icon: string, label: string, run: () => void, current = false) => (
    <button type="button" className={`sidebar-home-link sidebar-sub ${current ? 'sidebar-home-link-active' : ''}`} aria-current={current ? 'page' : undefined} onClick={run}><Icon name={icon} size={18} />{label}</button>
  )

  return (
    <aside className="sidebar">
      <div className="sidebar-scroll">
        <div className="sidebar-section">{links(main)}</div>
        {(areas.length > 0 || can(access, 'areas.criar')) && (
          <div className="sidebar-section">
            <AreaSwitcher areas={areas} areaId={areaId} onArea={onArea} onCreate={can(access, 'areas.criar') ? onNewArea : undefined} />
            {areaId !== undefined && (
              <div className="sidebar-area" role="group" aria-label="Nesta área">
                {sub('view_kanban', 'Quadros', () => onArea(areaId), page === 'boards')}
                {can(access, 'area.participantes', areaId) && sub('group', 'Membros', () => onAreaSettings(areaId, 'people'))}
                {can(access, 'area.configurar', areaId) && sub('settings', 'Configurações', () => onAreaSettings(areaId, 'general'))}
              </div>
            )}
          </div>
        )}
        <div className="sidebar-section">{links(modules)}</div>
      </div>
      <p className="sidebar-version">{import.meta.env.VITE_APP_VERSION || 'dev'}</p>
    </aside>
  )
}
