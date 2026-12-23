import { useEffect, useState } from 'react'
import type { Attachment } from '../api.ts'
import Icon from './Icon.tsx'

// So formatos de foto. SVG fica de fora porque pode carregar codigo
const IMAGE = /\.(png|jpe?g|gif|webp)$/i
const size = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`

export default function Attachments({ files, url }: { files: Attachment[]; url: string }) {
  const [shown, setShown] = useState<number>()
  const images = files.filter((f) => IMAGE.test(f.name))
  const others = files.filter((f) => !IMAGE.test(f.name))
  const at = images.findIndex((f) => f.id === shown)
  const current = images[at]

  useEffect(() => {
    if (at < 0) return
    function keys(event: KeyboardEvent) {
      if (event.key === 'Escape') setShown(undefined)
      else if (event.key === 'ArrowRight') setShown(images[(at + 1) % images.length].id)
      else if (event.key === 'ArrowLeft') setShown(images[(at + images.length - 1) % images.length].id)
    }
    document.addEventListener('keydown', keys)
    return () => document.removeEventListener('keydown', keys)
  })

  return (
    <>
      {images.length > 0 && (
        <ul className="thumbs">
          {images.map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => setShown(f.id)} aria-label={`Ver ${f.name}`}>
                <img src={`${url}/${f.id}`} alt="" loading="lazy" />
              </button>
              <small title={f.name}>{f.name}</small>
            </li>
          ))}
        </ul>
      )}
      <ul className="files">
        {others.map((f) => (
          <li key={f.id}>
            <a href={`${url}/${f.id}`} download>{f.name}</a>
            <small>{size(f.size)}</small>
          </li>
        ))}
      </ul>
      {current && (
        <div className="viewer" role="dialog" aria-label={current.name} onClick={() => setShown(undefined)}>
          <div className="viewer-bar" onClick={(e) => e.stopPropagation()}>
            <span>{current.name} <small>{size(current.size)}</small></span>
            <a href={`${url}/${current.id}`} download title="Baixar" aria-label="Baixar"><Icon name="download" /></a>
            <button type="button" onClick={() => setShown(undefined)} title="Fechar" aria-label="Fechar imagem"><Icon name="close" /></button>
          </div>
          <img src={`${url}/${current.id}`} alt={current.name} onClick={(e) => e.stopPropagation()} />
          {images.length > 1 && <p>Use as setas do teclado para ver as outras ({at + 1} de {images.length})</p>}
        </div>
      )}
    </>
  )
}
