import { useState, type FormEvent } from 'react'
import { api, type Folder, type Project, type Workspace } from '../api.ts'
import Modal from './Modal.tsx'

export type NewStart = { areaId: number; folderId?: number }

type Props = {
  areas: Workspace[]; folders: Record<number, Folder[]>; start: NewStart
  onClose: () => void; onProject: (areaId: number, projectId: number) => void; onFolder: () => Promise<unknown>
}

const NEW = 'new'

/** Uma janela só para criar projeto ou pasta. A pasta nova também nasce de dentro do projeto. */
export default function NewItem({ areas, folders, start, onClose, onProject, onFolder }: Props) {
  const [kind, setKind] = useState<'project' | 'folder'>('project')
  const [areaId, setAreaId] = useState(start.areaId)
  const [folder, setFolder] = useState(String(start.folderId ?? ''))
  const [name, setName] = useState('')
  const [folderName, setFolderName] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setSaving(true)
    const base = `/workspaces/${areaId}`
    try {
      if (kind === 'folder') {
        await api(`${base}/folders`, 'POST', { name })
        await onFolder()
      } else {
        let folderId = folder && folder !== NEW ? Number(folder) : null
        if (folder === NEW) {
          folderId = (await api<Folder>(`${base}/folders`, 'POST', { name: folderName })).id
          // Se o projeto falhar, a pasta já existe: fica escolhida para a nova tentativa
          await onFolder()
          setFolder(String(folderId))
        }
        const created = await api<Project>(`${base}/projects`, 'POST', { name, folder_id: folderId })
        onProject(areaId, created.id)
      }
      onClose()
    } catch (e) {
      setError((e as Error).message)
      setSaving(false)
    }
  }

  return (
    <Modal title="Novo" onClose={onClose}>
      <form className="auth-form" onSubmit={submit}>
        <div className="new-kind" role="group" aria-label="O que criar">
          {([['project', 'Projeto'], ['folder', 'Pasta']] as const).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={kind === key} onClick={() => setKind(key)}>{label}</button>
          ))}
        </div>
        <label className="field">Nome<input className="input" required minLength={2} maxLength={60} autoFocus value={name} onChange={(e) => setName(e.target.value)} /></label>
        {areas.length > 1 && (
          <label className="field">Área
            <select className="input" value={areaId} onChange={(e) => { setAreaId(Number(e.target.value)); setFolder('') }}>
              {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
        )}
        {kind === 'project' && (
          <label className="field">Pasta
            <select className="input" value={folder} onChange={(e) => setFolder(e.target.value)}>
              <option value="">Sem pasta</option>
              {(folders[areaId] ?? []).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              <option value={NEW}>Nova pasta...</option>
            </select>
          </label>
        )}
        {kind === 'project' && folder === NEW && (
          <label className="field">Nome da pasta<input className="input" required minLength={2} maxLength={60} value={folderName} onChange={(e) => setFolderName(e.target.value)} /></label>
        )}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={saving}>Criar</button>
        </div>
      </form>
    </Modal>
  )
}
