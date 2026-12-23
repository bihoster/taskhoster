import type { Workspace } from '../api.ts'

/** Imagem da area ou, sem ela, a inicial na cor escolhida. */
export default function AreaIcon({ area }: { area: Pick<Workspace, 'name' | 'color' | 'icon_url'> }) {
  if (area.icon_url) return <img className="area-initial" src={area.icon_url} alt="" />
  return (
    <span className="area-initial" aria-hidden="true" style={area.color ? { background: area.color } : undefined}>
      {area.name.charAt(0).toUpperCase() || '?'}
    </span>
  )
}
