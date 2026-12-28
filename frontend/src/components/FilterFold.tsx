import { useState, type ReactNode } from 'react'
import Icon from './Icon.tsx'

/** No celular os filtros ficam recolhidos num botao, para os dados aparecerem primeiro. */
export default function FilterFold({ summary, active, children }: { summary: string; active: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={open ? 'filter-fold open' : 'filter-fold'}>
      <button type="button" className="filter-fold-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="filter_list" size={18} />
        <strong>Filtros</strong>
        <span>{summary}</span>
        {active && <span className="filter-fold-dot" title="Há filtros aplicados" />}
        <Icon name={open ? 'expand_less' : 'expand_more'} size={18} />
      </button>
      {children}
    </div>
  )
}
