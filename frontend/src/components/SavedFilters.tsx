import { useEffect, useState, type FormEvent } from 'react'
import { api } from '../api.ts'
import Icon from './Icon.tsx'

type Saved<F> = { id: number; name: string; filters: F }

/** Filtros guardados com nome: um clique aplica. */
export default function SavedFilters<F>({ current, canSave, onApply }: { current: F; canSave: boolean; onApply: (filters: F) => void }) {
  const [saved, setSaved] = useState<Saved<F>[]>([])
  const [name, setName] = useState<string>()
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState('')

  const load = () => api<Saved<F>[]>('/reports/filters').then((found) => { setSaved(found); setError('') })
  const fail = (e: Error) => setError(e.message)
  useEffect(() => { load().catch(fail) }, [])

  // Compara so o conteudo, sem depender da ordem das chaves
  const same = (a: F, b: F) => Object.keys(a as object).every((k) => JSON.stringify(a[k as keyof F]) === JSON.stringify(b[k as keyof F]))
  const active = saved.find((s) => same(current, s.filters))

  async function save(event: FormEvent) {
    event.preventDefault()
    try {
      await api('/reports/filters', 'POST', { name, filters: current })
      await load()
      setName(undefined)
    } catch (e) {
      fail(e as Error)
    }
  }

  async function remove(id: number) {
    try {
      await api(`/reports/filters/${id}`, 'DELETE')
      await load()
      setRemoving(false)
    } catch (e) {
      fail(e as Error)
    }
  }

  return (
    <div className="saved-filters">
      {saved.length > 0 && <span className="saved-title"><Icon name="bookmarks" size={16} />Salvos</span>}
      {saved.map((s) => (
        <button key={s.id} type="button" className="saved-item" aria-pressed={s.id === active?.id}
          onClick={() => { setRemoving(false); setName(undefined); onApply(s.filters) }}>{s.name}</button>
      ))}
      {active && (
        <button type="button" className="btn btn-ghost" onClick={() => (removing ? remove(active.id) : setRemoving(true))} onBlur={() => setRemoving(false)}>
          <Icon name="delete" size={16} />{removing ? `Confirmar exclusão de ${active.name}` : 'Excluir'}
        </button>
      )}
      {!active && canSave && (name === undefined
        ? <button type="button" className="btn btn-ghost" onClick={() => setName('')}><Icon name="bookmark_add" size={16} />Salvar este filtro</button>
        : (
          <form onSubmit={save} onKeyDown={(e) => e.key === 'Escape' && setName(undefined)}>
            <input className="input" autoFocus maxLength={40} placeholder="Nome do filtro" aria-label="Nome do filtro" value={name} onChange={(e) => setName(e.target.value)} />
            <button type="submit" className="btn btn-primary" disabled={!name.trim()}>Salvar</button>
            <button type="button" className="btn btn-ghost" onClick={() => setName(undefined)}>Cancelar</button>
          </form>
        ))}
      {error && <span className="auth-error" role="alert">{error}</span>}
    </div>
  )
}
