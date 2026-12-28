import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { api, type SearchResult } from '../api.ts'
import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import Icon from './Icon.tsx'

export default function SearchBar({ onOpen }: { onOpen: (result: SearchResult) => void }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [active, setActive] = useState(0)
  const { open, setOpen, containerRef } = useDropdownMenu()
  const input = useRef<HTMLInputElement>(null)
  // No celular o campo fica escondido atras da lupa
  const [expanded, setExpanded] = useState(false)
  useEffect(() => { if (expanded) input.current?.focus() }, [expanded])

  useEffect(() => {
    function shortcut(event: globalThis.KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setExpanded(true)
        input.current?.focus()
      }
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [])

  useEffect(() => {
    const term = query.trim()
    setResults([])
    if (!term) return setOpen(false)
    // Uma resposta antiga nao pode sobrescrever a busca mais nova
    let current = true
    const timer = setTimeout(() => {
      api<SearchResult[]>(`/search?q=${encodeURIComponent(term)}`)
        .then((found) => { if (current) { setResults(found); setActive(0); setOpen(true) } })
        .catch(() => undefined)
    }, 250)
    return () => { current = false; clearTimeout(timer) }
  }, [query])

  function choose(result: SearchResult) {
    setQuery('')
    setExpanded(false)
    onOpen(result)
  }

  function keys(event: KeyboardEvent) {
    // Esc limpa o que foi digitado
    if (event.key === 'Escape') {
      setExpanded(false)
      return setQuery('')
    }
    if (!open || !results.length) return
    if (event.key === 'ArrowDown') setActive((i) => (i + 1) % results.length)
    else if (event.key === 'ArrowUp') setActive((i) => (i - 1 + results.length) % results.length)
    else if (event.key === 'Enter') choose(results[active])
    else return
    event.preventDefault()
  }

  return (
    <>
    <button type="button" className="btn btn-ghost search-toggle" title="Buscar tarefas" aria-label="Abrir a busca" onClick={() => setExpanded(true)}>
      <Icon name="search" />
    </button>
    <div ref={containerRef} className={expanded ? 'search-bar expanded' : 'search-bar'}>
      <input ref={input} className="input search-bar-input" placeholder="Buscar tarefas..." aria-label="Buscar tarefas"
        value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={keys} />
      {!query && <kbd className="search-bar-shortcut">Ctrl K</kbd>}
      <button type="button" className="search-close" aria-label="Fechar a busca" onClick={() => { setQuery(''); setExpanded(false) }}>
        <Icon name="close" size={18} />
      </button>
      {open && (
        <div className="search-bar-dropdown">
          {results.length === 0 && <p className="search-bar-empty">Nenhum resultado encontrado.</p>}
          {results.map((r, i) => (
            <button key={r.task_id} className={i === active ? 'search-bar-item search-bar-item-active' : 'search-bar-item'}
              onClick={() => choose(r)} onMouseEnter={() => setActive(i)}>
              <span style={{ fontWeight: 600 }}>TH-{r.task_id} {r.title}</span>
              <span className="badge badge-name">{r.area}</span>
            </button>
          ))}
        </div>
      )}
    </div>
    </>
  )
}
