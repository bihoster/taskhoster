import { useState, type FormEvent } from 'react'
import type { Column, Rule, User } from '../api.ts'
import Icon from './Icon.tsx'
import Modal from './Modal.tsx'

type Props = {
  columns: Column[]
  members: User[]
  rules: Rule[]
  onSave: (rule: Omit<Rule, 'id'>) => Promise<unknown>
  onDelete: (id: number) => Promise<unknown>
  onClose: () => void
}

const EMPTY = { column: '', assignee: '', priority: '', days: '' }

/** Regras do projeto: o que acontece quando uma tarefa entra numa coluna. */
export default function Automations({ columns, members, rules, onSave, onDelete, onClose }: Props) {
  const [form, setForm] = useState(EMPTY)
  const [error, setError] = useState('')
  const set = (change: Partial<typeof EMPTY>) => setForm((f) => ({ ...f, ...change }))
  const column = (id: number) => columns.find((c) => c.id === id)?.name
  const existing = rules.find((r) => String(r.column_id) === form.column)
  const ready = form.column && (form.assignee || form.priority || form.days !== '')
  const [tab, setTab] = useState<'list' | 'form'>(rules.length ? 'list' : 'form')

  // A regra escrita como se fala
  function sentence(r: Rule) {
    const actions = [
      r.assignee_id && `passar para ${members.find((m) => m.id === r.assignee_id)?.name ?? 'uma pessoa que saiu da área'}`,
      r.priority && `marcar a prioridade ${r.priority}`,
      r.due_days !== null && (r.due_days === 0 ? 'definir o prazo para o mesmo dia' : `definir o prazo para dali a ${r.due_days} ${r.due_days === 1 ? 'dia' : 'dias'}`),
    ].filter(Boolean) as string[]
    const last = actions.pop()
    return `Quando uma tarefa entrar em ${column(r.column_id)}, ${actions.length ? `${actions.join(', ')} e ` : ''}${last}.`
  }

  // Escolher uma coluna que ja tem regra traz o que esta nela, para editar
  function pick(value: string) {
    const rule = rules.find((r) => String(r.column_id) === value)
    setForm({
      column: value,
      assignee: String(rule?.assignee_id ?? ''),
      priority: rule?.priority ?? '',
      days: String(rule?.due_days ?? ''),
    })
  }

  async function run(action: () => Promise<unknown>) {
    setError('')
    try {
      await action()
      setForm(EMPTY)
      setTab('list')
    } catch (e) {
      setError((e as Error).message)
    }
  }

  function save(event: FormEvent) {
    event.preventDefault()
    void run(() => onSave({
      column_id: Number(form.column),
      assignee_id: form.assignee ? Number(form.assignee) : null,
      priority: (form.priority || null) as Rule['priority'],
      due_days: form.days === '' ? null : Number(form.days),
    }))
  }

  return (
    <Modal title="Automações" onClose={onClose} full>
      <div className="rule-screen">
        <nav aria-label="Automações">
          <button type="button" aria-current={tab === 'list' || undefined} onClick={() => setTab('list')}><Icon name="bolt" size={18} />Regras ({rules.length})</button>
          <button type="button" aria-current={tab === 'form' || undefined} onClick={() => { setForm(EMPTY); setTab('form') }}><Icon name="add" size={18} />Criar regra</button>
        </nav>
        <div className="rule-content">
          <p className="muted">Quando uma tarefa entra na coluna, o que você escolher é aplicado sozinho e fica no histórico dela.</p>
          {error && <p className="auth-error" role="alert">{error}</p>}
          {tab === 'list' ? (
            rules.length === 0 ? <p className="muted">Este projeto ainda não tem regras.</p> : (
              <ul className="rule-list">
                {rules.map((r) => (
                  <li key={r.id}>
                    <Icon name="bolt" size={18} />
                    <span>{sentence(r)}</span>
                    <button type="button" className="btn btn-ghost btn-sm" aria-label={`Editar a regra de ${column(r.column_id)}`}
                      onClick={() => { pick(String(r.column_id)); setTab('form') }}>Editar</button>
                    <button type="button" className="btn btn-ghost btn-sm" aria-label={`Excluir a regra de ${column(r.column_id)}`}
                      onClick={() => void run(() => onDelete(r.id))}>Excluir</button>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <form className="rule-form" onSubmit={save}>
              <label>Quando uma tarefa entrar em
                <select className="input" value={form.column} onChange={(e) => pick(e.target.value)}>
                  <option value="">Escolha a coluna</option>
                  {columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label>passar para
                <select className="input" value={form.assignee} onChange={(e) => set({ assignee: e.target.value })}>
                  <option value="">Não mudar</option>
                  {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </label>
              <label>marcar a prioridade
                <select className="input" value={form.priority} onChange={(e) => set({ priority: e.target.value })}>
                  <option value="">Não mudar</option>
                  {['Alta', 'Média', 'Baixa'].map((p) => <option key={p}>{p}</option>)}
                </select>
              </label>
              <label>e definir o prazo para quantos dias depois
                <input className="input" type="number" min={0} max={365} placeholder="Não mudar" value={form.days} onChange={(e) => set({ days: e.target.value })} />
              </label>
              <button type="submit" className="btn btn-primary" disabled={!ready}>{existing ? 'Salvar alteração' : 'Criar regra'}</button>
            </form>
          )}
        </div>
      </div>
    </Modal>
  )
}
