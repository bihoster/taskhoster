import { useEffect, useState } from 'react'
import { api, type Situation } from '../api.ts'
import { situationName } from '../situation.ts'
import Modal from './Modal.tsx'

type Preview = { folder: string; left: number; projects: { name: string; situation: Situation; responsible: string | null; tasks: number; keeps_card: boolean }[] }
type Props = { path: string; name: string; onClose: () => void; onDone: () => Promise<unknown> }

/** Mostra no que o quadro vai virar antes de mudar qualquer coisa. */
export default function ConvertBoard({ path, name, onClose, onDone }: Props) {
  const [preview, setPreview] = useState<Preview>()
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => { api<Preview>(path).then(setPreview).catch((e: Error) => setError(e.message)) }, [path])

  async function convert() {
    setError('')
    setSaving(true)
    try {
      await api(path, 'POST')
      await onDone()
      onClose()
    } catch (e) {
      setError((e as Error).message)
      setSaving(false)
    }
  }

  const count = preview?.projects.length ?? 0
  return (
    <Modal title="Converter em projetos" onClose={onClose} wide>
      {preview && (
        <>
          <p>O projeto <strong>{name}</strong> vira a pasta <strong>{preview.folder}</strong>, com {count === 1 ? '1 projeto' : `${count} projetos`}:</p>
          <div className="convert-list">
            <table>
              <thead><tr><th>Projeto</th><th>Situação</th><th>Responsável</th><th>Tarefas</th></tr></thead>
              <tbody>
                {preview.projects.map((p, i) => (
                  <tr key={i}>
                    <td>{p.name}{p.keeps_card && <small className="muted"> o cartão vai junto como tarefa</small>}</td>
                    <td>{situationName(p.situation)}</td>
                    <td>{p.responsible ?? 'Livre'}</td>
                    <td>{p.tasks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="convert-notes muted">
            <li>O projeto antigo fica arquivado. Nada é apagado.</li>
            <li>As subtarefas saem dele e vão para os projetos, com o histórico.</li>
            <li>Raias, sprints, automações e dependências entre projetos não passam.</li>
            {preview.left > 0 && <li>Cartões arquivados ficam no projeto antigo: {preview.left}.</li>}
            <li>Não há botão de desfazer.</li>
          </ul>
        </>
      )}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-primary" disabled={!count || saving} onClick={() => void convert()}>Converter</button>
      </div>
    </Modal>
  )
}
