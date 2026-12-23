import { useState } from 'react'
import type { Act, Attachment, CheckItem, Column, Comment, Entry, Kind, Label, Lane, Priority, Task, TaskChange, User } from '../api.ts'
import { moment } from '../format.ts'
import Checklist from './Checklist.tsx'
import Comments from './Comments.tsx'
import Icon from './Icon.tsx'
import Labels from './Labels.tsx'
import Swatches from './Swatches.tsx'

type Props = {
  canEdit: boolean
  canComment: boolean
  canAttach: boolean
  canManage: boolean
  // Acabou de ser criada: o titulo vem selecionado para escrever por cima
  fresh: boolean
  task: Task
  columns: Column[]
  lanes: Lane[]
  members: User[]
  history: Entry[]
  files: Attachment[]
  // Endereco da lista de anexos, para os links de baixar
  filesUrl: string
  onUpload: (file: File) => void
  comments: Comment[]
  onComment: (body: string) => Promise<boolean>
  onClose: () => void
  onChange: (change: TaskChange) => void
  labels: Label[]
  projectId: number
  checklist: CheckItem[]
  act: Act
  onCopy?: () => void
}

type Tab = 'details' | 'comments' | 'files' | 'history'

export default function TaskPanel({ canEdit, canComment, canAttach, canManage, fresh, task, columns, lanes, members, history, files, filesUrl, onClose, onChange, onUpload, comments, onComment, labels, projectId, checklist, act, onCopy }: Props) {
  const [tab, setTab] = useState<Tab>('details')
  const gone = task.assignee_id !== null && !members.some((m) => m.id === task.assignee_id)
  const tabs: [Tab, string, string, number?][] = [
    ['details', 'Detalhes', 'subject'],
    ['comments', 'Comentários', 'chat_bubble', comments.length],
    ['files', 'Anexos', 'attach_file', files.length],
    ['history', 'Histórico', 'history'],
  ]
  return (
    <aside className="panel" aria-label={`Tarefa TH-${task.id}`}>
      <header>
        <small>TH-{task.id}</small>
        <button className="btn btn-ghost" onClick={onClose} title="Fechar" aria-label="Fechar"><Icon name="close" /></button>
      </header>
      {task.cover && <div className="panel-cover" style={{ background: task.cover }} />}
      {task.archived && (
        <div className="panel-archived" role="status">
          <Icon name="inventory_2" size={18} />Esta tarefa está arquivada.
          {canEdit && <button type="button" className="btn btn-secondary btn-sm" onClick={() => onChange({ archived: false })}>Restaurar</button>}
        </div>
      )}
      <fieldset className="plain" disabled={!canEdit}>
        <button type="button" className={task.done ? 'done-toggle on' : 'done-toggle'} aria-pressed={!!task.done} onClick={() => onChange({ done: !task.done })}>
          <Icon name={task.done ? 'check_circle' : 'radio_button_unchecked'} size={18} />{task.done ? 'Concluída' : 'Marcar como concluída'}
        </button>
        <input className="input title" aria-label="Título" key={`t${task.title}`} defaultValue={task.title} maxLength={200}
          // So enquanto a tarefa ainda nao ganhou nome
          autoFocus={fresh && task.title === 'Nova tarefa'} onFocus={(e) => e.target.value === 'Nova tarefa' && e.target.select()}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          onBlur={(e) => {
            const title = e.target.value.trim()
            if (title && title !== task.title) onChange({ title })
            else e.target.value = task.title
          }} />
      </fieldset>
      <div className="settings-tabs panel-tabs" role="tablist">
        {tabs.map(([id, label, icon, count]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'settings-tab settings-tab-active' : 'settings-tab'}
            onClick={() => setTab(id)}>
            <Icon name={icon} size={16} />{label}{!!count && <span className="tab-count">{count}</span>}
          </button>
        ))}
      </div>
      {/* As abas ficam montadas para um comentario pela metade nao se perder */}
      <div role="tabpanel" hidden={tab !== 'details'}>
        <Labels task={task} labels={labels} projectId={projectId} canEdit={canEdit} canManage={canManage} act={act} />
        <fieldset className="plain" disabled={!canEdit}>
          <h3>Descrição</h3>
          <textarea className="input" aria-label="Descrição" rows={5} maxLength={10000} placeholder="Descrição"
            key={`d${task.description}`} defaultValue={task.description}
            onBlur={(e) => e.target.value !== task.description && onChange({ description: e.target.value })} />
          <dl>
            <dt>Tipo</dt>
            <dd>
              <select className="input" aria-label="Tipo" value={task.kind ?? 'Tarefa'} onChange={(e) => onChange({ kind: e.target.value as Kind })}>
                {['Tarefa', 'Bug', 'História'].map((k) => <option key={k}>{k}</option>)}
              </select>
            </dd>
            <dt>Situação</dt>
            <dd>
              <select className="input" aria-label="Situação" value={task.column_id} onChange={(e) => onChange({ column_id: Number(e.target.value) })}>
                {columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </dd>
            {lanes.length > 0 && (<>
            <dt>Raia</dt>
            <dd>
              <select className="input" aria-label="Raia" value={task.lane_id ?? ''}
                onChange={(e) => onChange({ lane_id: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Sem raia</option>
                {lanes.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </dd>
            </>)}
            <dt>Responsável</dt>
            <dd>
              <select className="input" aria-label="Responsável" value={task.assignee_id ?? ''}
                onChange={(e) => onChange({ assignee_id: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Ninguém</option>
                {gone && <option value={task.assignee_id!}>Fora da área</option>}
                {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </dd>
            <dt>Prazo</dt>
            <dd>
              <input className="input" type="date" aria-label="Prazo" key={`p${task.due}`} defaultValue={task.due ?? ''}
                onBlur={(e) => e.target.value !== (task.due ?? '') && onChange({ due: e.target.value || null })} />
            </dd>
            <dt>Prioridade</dt>
            <dd>
              <select className="input" aria-label="Prioridade" value={task.priority} onChange={(e) => onChange({ priority: e.target.value as Priority })}>
                {['Alta', 'Média', 'Baixa'].map((p) => <option key={p}>{p}</option>)}
              </select>
            </dd>
            <dt>Capa</dt>
            <dd><Swatches label="Capa" value={task.cover} allowNone onChange={(cover) => onChange({ cover })} /></dd>
          </dl>
        </fieldset>
        <Checklist taskId={task.id} items={checklist} canEdit={canEdit} act={act} />
        {(onCopy || canEdit) && (
          <div className="panel-actions">
            {onCopy && <button type="button" className="btn btn-secondary btn-sm" onClick={onCopy}><Icon name="content_copy" size={16} />Copiar</button>}
            {canEdit && !task.archived && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onChange({ archived: true })}><Icon name="inventory_2" size={16} />Arquivar</button>
            )}
          </div>
        )}
      </div>
      <div role="tabpanel" hidden={tab !== 'comments'}>
        {comments.length === 0 && <p className="muted">Nenhum comentário ainda.</p>}
        <Comments comments={comments} members={members} onSend={onComment} canSend={canComment} />
      </div>
      <div role="tabpanel" hidden={tab !== 'files'}>
        {files.length === 0 && <p className="muted">Nenhum anexo ainda.</p>}
        <ul className="files">
          {files.map((f) => (
            <li key={f.id}>
              <a href={`${filesUrl}/${f.id}`} download>{f.name}</a>
              <small>{Math.max(1, Math.round(f.size / 1024))} KB</small>
            </li>
          ))}
        </ul>
        {canAttach && (<>
          <input type="file" aria-label="Anexar arquivo"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) onUpload(file)
              e.target.value = ''
            }} />
          <p className="hint">Até 10 MB. Um anexo enviado não pode ser removido.</p>
        </>)}
      </div>
      <div role="tabpanel" hidden={tab !== 'history'}>
        <ul className="history">
          {history.map((h, i) => (
            <li key={i}>
              <strong>{h.who}</strong> {h.what}
              <small>{moment(h.at)}</small>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  )
}
