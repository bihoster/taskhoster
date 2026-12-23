import { useEffect, useState } from 'react'
import { api, type AuditOptions, type AuditRow } from '../api.ts'
import PageTitle from '../components/PageTitle.tsx'

const LABELS: Record<string, string> = {
  admin_criado: 'criou a conta de administrador',
  entrou: 'entrou no sistema',
  saiu: 'saiu do sistema',
  entrada_recusada: 'tentou entrar e foi recusado',
  pessoa_criada: 'cadastrou a pessoa',
  pessoa_desativada: 'desativou a pessoa',
  pessoa_reativada: 'reativou a pessoa',
  area_criada: 'criou a área',
  pessoa_incluida_na_area: 'incluiu na área',
  pessoa_removida_da_area: 'removeu da área',
  projeto_criado: 'criou o projeto',
  coluna_criada: 'criou a coluna',
  tarefa_criada: 'criou uma tarefa',
  tarefa_alterada: 'alterou uma tarefa',
  comentario: 'comentou',
  anexo_enviado: 'enviou um anexo',
  nome_alterado: 'alterou o próprio nome',
  senha_alterada: 'trocou a própria senha',
}

function sentence(row: AuditRow) {
  if (row.detail) return `${row.target}: ${row.detail}`
  const label = LABELS[row.action] ?? row.action
  return row.target ? `${label} ${row.target}` : label
}

// A data do filtro e o dia no horario de quem consulta
function instant(date: string, nextDay = false) {
  const value = new Date(`${date}T00:00:00`)
  if (nextDay) value.setDate(value.getDate() + 1)
  return value.toISOString()
}

export default function Audit() {
  const [options, setOptions] = useState<AuditOptions>()
  const [filters, setFilters] = useState({ workspace_id: '', actor: '', action: '', from: '', to: '' })
  const [rows, setRows] = useState<AuditRow[]>([])
  const [more, setMore] = useState(false)
  const [error, setError] = useState('')

  async function load(before?: number) {
    setError('')
    const query = new URLSearchParams()
    if (filters.workspace_id) query.set('workspace_id', filters.workspace_id)
    if (filters.actor) query.set('actor', filters.actor)
    if (filters.action) query.set('action', filters.action)
    if (filters.from) query.set('since', instant(filters.from))
    if (filters.to) query.set('until', instant(filters.to, true))
    if (before) query.set('before', String(before))
    try {
      const page = await api<{ items: AuditRow[]; more: boolean }>(`/audit?${query}`)
      setRows((current) => (before ? [...current, ...page.items] : page.items))
      setMore(page.more)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  useEffect(() => { api<AuditOptions>('/audit/options').then(setOptions).catch((e: Error) => setError(e.message)) }, [])
  useEffect(() => { load() }, [filters])

  const set = (name: keyof typeof filters, value: string) => setFilters((current) => ({ ...current, [name]: value }))

  return (
    <>
      <PageTitle icon="fact_check" subtitle="Quem fez o quê e quando. Estes registros não podem ser alterados.">Auditoria</PageTitle>
      <div className="settings-section">
      <div className="filters">
        <label className="field">Área
          <select className="input" value={filters.workspace_id} onChange={(e) => set('workspace_id', e.target.value)}>
            <option value="">Todas</option>
            {options?.areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        <label className="field">Pessoa
          <select className="input" value={filters.actor} onChange={(e) => set('actor', e.target.value)}>
            <option value="">Todas</option>
            {options?.people.map((p) => <option key={p}>{p}</option>)}
          </select>
        </label>
        <label className="field">Ação
          <select className="input" value={filters.action} onChange={(e) => set('action', e.target.value)}>
            <option value="">Todas</option>
            {options?.actions.map((a) => <option key={a} value={a}>{LABELS[a] ?? a}</option>)}
          </select>
        </label>
        <label className="field">De<input className="input" type="date" value={filters.from} onChange={(e) => set('from', e.target.value)} /></label>
        <label className="field">Até<input className="input" type="date" value={filters.to} onChange={(e) => set('to', e.target.value)} /></label>
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <table className="table">
        <thead><tr><th>Quando</th><th>Quem</th><th>Área</th><th>O quê</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{new Date(r.at).toLocaleString('pt-BR')}</td>
              <td>{r.who}</td>
              <td>{r.area ?? ''}</td>
              <td className="what">{sentence(r)}{r.hidden && <em> (conteúdo restrito à área)</em>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && !error && <p className="empty-state">Nenhum registro com estes filtros.</p>}
      {more && <button className="btn btn-secondary" onClick={() => load(rows[rows.length - 1].id)}>Carregar mais</button>}
      </div>
    </>
  )
}
