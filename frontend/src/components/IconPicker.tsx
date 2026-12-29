import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { AREA_ICONS } from '../areaIcons.ts'
import { plain } from '../format.ts'
import Icon from './Icon.tsx'

export const COLORS: [string, string][] = [
  ['#1e3a6b', 'Marinho'], ['#0b6bcb', 'Azul'], ['#0f7b6c', 'Verde-água'], ['#2e7d32', 'Verde'],
  ['#b45309', 'Laranja'], ['#c0392b', 'Vermelho'], ['#ad1457', 'Rosa'], ['#6b3fa0', 'Roxo'],
]
export const DEFAULT_COLOR = COLORS[0][0]

type Props = {
  name: string
  color: string
  symbol: string
  onColor: (color: string) => void
  onSymbol: (symbol: string) => void
  onClose: () => void
  /** Imagem propria: so depois que a area existe */
  image?: { present: boolean; onUpload: (file: File) => void; onRemove: () => void }
}

/** Painel de icone e cor, como o do Notion: cor em cima, busca e a grade de icones. */
export default function IconPicker({ name, color, symbol, onColor, onSymbol, onClose, image }: Props) {
  const [query, setQuery] = useState('')
  const found = AREA_ICONS.filter(([, label]) => plain(label).includes(plain(query.trim())))
  const panel = useRef<HTMLDivElement>(null)

  // Sem botao de fechar: clicar fora fecha (o botao que abre o painel cuida do proprio clique)
  useEffect(() => {
    function outside(event: MouseEvent) {
      const target = event.target as Element
      if (!panel.current?.contains(target) && !target.closest('.area-icon-button')) onClose()
    }
    document.addEventListener('mousedown', outside)
    return () => document.removeEventListener('mousedown', outside)
  }, [onClose])

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      // Fecha so o painel, nao a janela
      event.nativeEvent.stopImmediatePropagation()
      onClose()
    }
  }

  function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (file) image!.onUpload(file)
    event.target.value = ''
  }

  const tile = (id: string, label: string) => (
    <button key={id || 'initial'} type="button" className="area-symbol" aria-label={label} title={label} aria-pressed={id === symbol}
      style={id === symbol ? { background: color } : undefined} onClick={() => onSymbol(id)}>
      {id ? <Icon name={id} size={22} /> : name.trim().charAt(0).toUpperCase() || 'A'}
    </button>
  )

  return (
    <div ref={panel} className="icon-picker" role="group" aria-label="Ícone e cor" onKeyDown={keyDown}>
      <div className="area-colors">
        {COLORS.map(([value, label]) => (
          <button key={value} type="button" className="area-color" style={{ background: value }} aria-label={label} title={label}
            aria-pressed={value === color} onClick={() => onColor(value)}>
            {value === color && <Icon name="check" size={16} />}
          </button>
        ))}
      </div>
      <input className="input" type="search" aria-label="Buscar ícone" placeholder="Buscar ícone" value={query} autoFocus
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          // Enter escolhe o primeiro achado em vez de enviar o formulario
          if (e.key !== 'Enter') return
          e.preventDefault()
          if (query.trim() && found[0]) onSymbol(found[0][0])
        }} />
      <div className="area-symbols">
        {!query && tile('', 'Inicial do nome')}
        {found.map(([id, label]) => tile(id, label))}
      </div>
      {found.length === 0 && <p className="muted">Nenhum ícone com esse nome.</p>}
      {image && (
        <div className="icon-picker-foot">
          <label className="btn btn-ghost btn-sm">
            <Icon name="upload" size={16} />{image.present ? 'Trocar imagem' : 'Enviar imagem'}
            <input type="file" accept="image/png,image/jpeg" className="visually-hidden" onChange={upload} />
          </label>
          {image.present && <button type="button" className="btn btn-ghost btn-sm" onClick={image.onRemove}>Remover imagem</button>}
        </div>
      )}
    </div>
  )
}
