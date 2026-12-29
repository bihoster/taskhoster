import { useState } from 'react'

/** Interrogação no topo do painel: ao passar o mouse, focar ou clicar explica cada nível. */
export default function LevelsHelp({ levels }: { levels: { name: string; text: string }[] }) {
  const [pinned, setPinned] = useState(false)
  const [hover, setHover] = useState(false)
  return (
    <span className="rpt-help" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <button type="button" className="rpt-help-trigger" aria-label="Entenda os níveis de permissão" aria-expanded={pinned || hover}
        onClick={() => setPinned((p) => !p)} onBlur={() => setPinned(false)}>?</button>
      {(pinned || hover) && (
        <div className="rpt-help-pop" role="tooltip">
          <strong>Níveis de permissão</strong>
          <dl>{levels.map((level) => <div key={level.name}><dt>{level.name}</dt><dd>{level.text}</dd></div>)}</dl>
        </div>
      )}
    </span>
  )
}
