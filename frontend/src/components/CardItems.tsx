import { useEffect, useState } from 'react'
import type { CheckList } from '../api.ts'

export type CardChecklist = {
  load: (taskId: number) => Promise<CheckList[]>
  toggle: (taskId: number, itemId: number, done: boolean) => Promise<boolean>
}

type Props = CardChecklist & { taskId: number; done: number; total: number; canEdit: boolean }

/** Os itens do checklist abertos embaixo do cartao. Marcar aqui vale o mesmo que marcar dentro da tarefa. */
export default function CardItems({ taskId, done, total, canEdit, load, toggle }: Props) {
  const [lists, setLists] = useState<CheckList[]>()
  const [failed, setFailed] = useState(false)
  // O que acabou de ser clicado aparece marcado antes da resposta do servidor
  const [pending, setPending] = useState<Record<number, boolean>>({})

  // Os numeros do cartao mudam quando alguem marca, cria ou tira um item, e a lista vem de novo
  useEffect(() => {
    let current = true
    load(taskId).then((found) => { if (current) { setLists(found); setPending({}); setFailed(false) } })
      .catch(() => { if (current) setFailed(true) })
    return () => { current = false }
  }, [taskId, done, total])

  if (failed) return <p className="card-items muted">Não foi possível carregar o checklist.</p>
  if (!lists) return <p className="card-items muted">Carregando...</p>

  async function mark(itemId: number, value: boolean) {
    setPending((p) => ({ ...p, [itemId]: value }))
    if (!(await toggle(taskId, itemId, value))) setPending((p) => ({ ...p, [itemId]: !value }))
  }

  return (
    <ul className="card-items" aria-label="Itens do checklist">
      {lists.flatMap((list) => list.items).map((item) => {
        const checked = pending[item.id] ?? item.done
        return (
          <li key={item.id}>
            <label className={checked ? 'checked' : undefined}>
              <input type="checkbox" checked={checked} disabled={!canEdit} onChange={(e) => void mark(item.id, e.target.checked)} />
              <span>{item.text}</span>
            </label>
          </li>
        )
      })}
    </ul>
  )
}
