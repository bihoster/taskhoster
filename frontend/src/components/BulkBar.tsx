import { useState } from 'react'
import type { BulkChange, Column, Sprint, User } from '../api.ts'
import AssigneePicker from './AssigneePicker.tsx'
import Calendar from './Calendar.tsx'
import Chip from './Chip.tsx'

type Props = { count: number; columns: Column[]; members: User[]; sprints?: Sprint[]; onApply: (change: BulkChange) => Promise<void>; onClear: () => void }

/** Alteracao de varias tarefas de uma vez, na Lista e no quadro. */
export default function BulkBar({ count, columns, members, sprints = [], onApply, onClear }: Props) {
  const [busy, setBusy] = useState(false)
  const [archiving, setArchiving] = useState(false)

  async function apply(change: BulkChange) {
    setBusy(true)
    await onApply(change)
    setBusy(false)
    setArchiving(false)
  }

  return (
    <fieldset className="bulk-bar" disabled={busy} aria-label="Alterar as marcadas">
      <strong role="status">{count === 1 ? '1 marcada' : `${count} marcadas`}</strong>
      <Chip label="Mudar situação" value="Situação">
        {(close) => (
          <div role="listbox" aria-label="Situação">
            {columns.map((c) => (
              <button key={c.id} type="button" role="option" aria-selected={false} className="chip-option"
                onClick={() => { close(); void apply({ column_id: c.id }) }}><span>{c.name}</span></button>
            ))}
          </div>
        )}
      </Chip>
      <Chip label="Incluir responsável" value="Responsável">
        {/* Soma a pessoa a quem ja esta em cada tarefa; Ninguem tira todos */}
        {(close) => <AssigneePicker members={members} value={[]} onChange={([added]) => {
          close()
          void apply(added ? (task) => ({ assignee_ids: [...new Set([...task.assignee_ids, added])] }) : { assignee_ids: [] })
        }} />}
      </Chip>
      <Chip label="Mudar prazo" value="Prazo">
        {(close) => <Calendar value={null} onPick={(due) => { close(); void apply({ due }) }} />}
      </Chip>
      {sprints.length > 0 && (
        <Chip label="Mudar sprint" value="Sprint">
          {(close) => (
            <div role="listbox" aria-label="Sprint">
              {[{ id: null, name: 'Fora de sprint' }, ...sprints.filter((s) => !s.closed_at)].map((s) => (
                <button key={s.id ?? 0} type="button" role="option" aria-selected={false} className="chip-option"
                  onClick={() => { close(); void apply({ sprint_id: s.id }) }}><span>{s.name}</span></button>
              ))}
            </div>
          )}
        </Chip>
      )}
      {/* Arquivar pede um segundo clique */}
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => (archiving ? void apply({ archived: true }) : setArchiving(true))}>
        {archiving ? `Confirmar: arquivar ${count}` : 'Arquivar'}
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onClear}>Desmarcar</button>
    </fieldset>
  )
}
