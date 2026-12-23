import { useState, type FormEvent } from 'react'
import type { Act, Label, Task } from '../api.ts'
import ConfirmDialog from './ConfirmDialog.tsx'
import { COLORS } from './IconPicker.tsx'
import Icon from './Icon.tsx'
import Swatches from './Swatches.tsx'

type Props = { task: Task; labels: Label[]; projectId: number; canEdit: boolean; canManage: boolean; act: Act; picking: boolean; onPicking: (open: boolean) => void }

export default function Labels({ task, labels, projectId, canEdit, canManage, act, picking, onPicking }: Props) {
  // Etiqueta em edicao; id zero e uma nova
  const [form, setForm] = useState<Label>()
  const [removing, setRemoving] = useState<Label>()
  const chosen = task.label_ids ?? []
  const base = `/projects/${projectId}/labels`

  async function submit(event: FormEvent) {
    event.preventDefault()
    const body = { name: form!.name.trim(), color: form!.color }
    if (!body.name) return
    if (await act(form!.id ? `${base}/${form!.id}` : base, form!.id ? 'PATCH' : 'POST', body)) setForm(undefined)
  }

  // Sem etiqueta marcada nem escolha aberta, a secao nem aparece
  if (!picking && !labels.some((l) => chosen.includes(l.id))) return null

  return (
    <section onKeyDown={(e) => { if (e.key === 'Escape' && picking) { e.stopPropagation(); onPicking(false); setForm(undefined) } }}>
      <h3><Icon name="label" size={18} />Etiquetas</h3>
      <div className="label-row">
        {labels.filter((l) => chosen.includes(l.id)).map((l) => <span key={l.id} className="label" style={{ background: l.color }}>{l.name}</span>)}
        {canEdit && (
          <button type="button" className="btn btn-ghost btn-sm" aria-expanded={picking} onClick={() => { onPicking(!picking); setForm(undefined) }}>
            <Icon name={picking ? 'expand_less' : 'add'} size={16} />{picking ? 'Fechar' : 'Etiqueta'}
          </button>
        )}
      </div>
      {picking && (
        <div className="label-picker">
          {labels.map((l) => (
            <div key={l.id} className="label-option">
              <button type="button" className="label" style={{ background: l.color }} aria-pressed={chosen.includes(l.id)}
                onClick={() => void act(`/tasks/${task.id}/labels/${l.id}`, chosen.includes(l.id) ? 'DELETE' : 'PUT')}>
                {l.name}{chosen.includes(l.id) && <Icon name="check" size={16} />}
              </button>
              <button type="button" className="add" aria-label={`Editar etiqueta ${l.name}`} title="Editar" onClick={() => setForm(l)}>
                <Icon name="edit" size={16} />
              </button>
            </div>
          ))}
          {form ? (
            <form className="label-form" onSubmit={submit}>
              <input className="input" aria-label="Nome da etiqueta" placeholder="Nome da etiqueta" maxLength={40} autoFocus
                value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Swatches label="Cor da etiqueta" value={form.color} onChange={(color) => setForm({ ...form, color: color! })} />
              <div className="form-actions">
                {form.id > 0 && canManage && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRemoving(form)}>Excluir</button>}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm(undefined)}>Cancelar</button>
                <button type="submit" className="btn btn-primary btn-sm">Salvar etiqueta</button>
              </div>
            </form>
          ) : (
            <button type="button" className="add" onClick={() => setForm({ id: 0, name: '', color: COLORS[labels.length % COLORS.length][0] })}>
              <Icon name="add" size={16} />Criar etiqueta
            </button>
          )}
        </div>
      )}
      {removing && (
        <ConfirmDialog title="Excluir etiqueta" confirmLabel="Excluir" message={`Excluir "${removing.name}"? Ela sai de todos os cartões deste projeto.`}
          onCancel={() => setRemoving(undefined)}
          onConfirm={() => { const id = removing.id; setRemoving(undefined); setForm(undefined); void act(`${base}/${id}`, 'DELETE') }} />
      )}
    </section>
  )
}
