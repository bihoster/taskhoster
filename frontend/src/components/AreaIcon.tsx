import type { Workspace } from '../api.ts'
import Icon from './Icon.tsx'

/** Imagem da area; sem ela, o icone pronto ou a inicial, na cor escolhida. */
export default function AreaIcon({ area }: { area: Pick<Workspace, 'name' | 'color' | 'symbol' | 'icon_url'> }) {
  if (area.icon_url) return <img className="area-initial" src={area.icon_url} alt="" />
  return (
    <span className="area-initial" aria-hidden="true" style={area.color ? { background: area.color } : undefined}>
      {area.symbol ? <Icon name={area.symbol} size={16} /> : area.name.charAt(0).toUpperCase() || '?'}
    </span>
  )
}
