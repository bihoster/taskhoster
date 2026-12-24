import { useEffect, useState } from 'react'
import { api, type Report, type Workspace } from '../api.ts'
import { Donut, LineChart } from '../components/audit/charts.tsx'
import ChipMenu from '../components/ChipMenu.tsx'
import Icon from '../components/Icon.tsx'
import PageTitle from '../components/PageTitle.tsx'
import UserAvatar from '../components/UserAvatar.tsx'
import { day } from '../format.ts'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function change(now: number, before: number) {
  if (now === before) return 'igual à semana anterior'
  return `${Math.abs(now - before)} a ${now > before ? 'mais' : 'menos'} que na semana anterior`
}

function Stat({ icon, label, value, hint, danger }: { icon: string; label: string; value: number; hint: string; danger?: boolean }) {
  return (
    <div className={danger ? 'audit-stat audit-stat-danger' : 'audit-stat'}>
      <span className="audit-stat-icon"><Icon name={icon} size={22} /></span>
      <div>
        <div className="audit-stat-value">{value}</div>
        <div className="audit-stat-label">{label}</div>
        <div className="report-hint">{hint}</div>
      </div>
    </div>
  )
}

/** Tres perguntas de quem lidera: o que saiu, o que atrasou e quem esta carregado. */
export default function Reports({ areas }: { areas: Workspace[] }) {
  const [area, setArea] = useState(0)
  const [report, setReport] = useState<Report>()
  const [error, setError] = useState('')

  useEffect(() => {
    // A resposta de uma area que ja nao esta escolhida e descartada
    let current = true
    api<Report>(area ? `/reports?workspace_id=${area}` : '/reports')
      .then((found) => { if (current) { setReport(found); setError('') } })
      .catch((e: Error) => { if (current) setError(e.message) })
    return () => { current = false }
  }, [area])

  const busiest = Math.max(1, ...(report?.people.map((p) => p.open) ?? []))
  const average = report ? report.weeks.reduce((sum, w) => sum + w.done, 0) / report.weeks.length : 0

  return (
    <>
      <div className="report-head">
        <PageTitle icon="bar_chart" subtitle={report && !report.team
          ? 'Os seus números. Para ver a equipe é preciso a permissão “Ver relatórios da equipe”.'
          : report?.partial ? 'Da equipe onde você tem permissão; nas outras áreas, só os seus.'
            : 'Entregas, atrasos e carga das áreas de que você participa.'}>Relatórios</PageTitle>
        <ChipMenu label="Área de trabalho" value={area} onChange={setArea} icon={<Icon name="folder_copy" size={16} />}
          options={[{ value: 0, label: 'Todas as áreas' }, ...areas.map((a) => ({ value: a.id, label: a.name }))]} />
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {report && (
        <>
          <div className="audit-stats">
            <Stat icon="task_alt" label="Entregues em 7 dias" value={report.delivered} hint={change(report.delivered, report.delivered_before)} />
            <Stat icon="pending_actions" label="Abertas" value={report.open} hint={`${report.no_due} sem prazo`} />
            <Stat icon="event_busy" label="Atrasadas" value={report.late} danger={report.late > 0}
              hint={report.open ? `${Math.round((report.late / report.open) * 100)}% das abertas` : 'nada aberto'} />
            <Stat icon="upcoming" label="Vencem em 7 dias" value={report.soon} hint="contando hoje" />
          </div>
          <div className="report-panels">
            <section className="audit-panel">
              <h3>Entregas por semana</h3>
              <p className="audit-panel-hint">Média de {average.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} por semana nas últimas 8</p>
              <LineChart data={report.weeks.map((w) => ({ label: w.start, value: w.done }))}
                formatLabel={(start) => day(start).slice(0, 5)} describe={(n) => plural(n, 'entrega', 'entregas')} />
            </section>
            <section className="audit-panel">
              <h3>Prazos das abertas</h3>
              <Donut centerLabel="abertas" emptyText="Nenhuma tarefa aberta." parts={[
                { key: 'late', label: 'Atrasadas', value: report.late, color: 'var(--color-danger)' },
                { key: 'soon', label: 'Em 7 dias', value: report.soon, color: 'var(--color-warning)' },
                { key: 'later', label: 'Depois', value: report.later, color: 'var(--color-primary-text)' },
                { key: 'no_due', label: 'Sem prazo', value: report.no_due, color: 'var(--color-accent)' },
              ]} />
            </section>
          </div>
          <section className="audit-panel">
            <h3>{report.team ? 'Carga por pessoa' : 'Sua carga'}</h3>
            {report.people.length === 0 ? <p className="audit-empty">Nada aberto nem entregue nesta semana.</p> : (
              <table className="report-table">
                <thead>
                  <tr>
                    <th>Pessoa</th>
                    <th><span className="report-key on-time" />No prazo<span className="report-key late" />Atrasadas</th>
                    <th>Abertas</th>
                    <th>Atrasadas</th>
                    <th>Entregues 7 dias</th>
                  </tr>
                </thead>
                <tbody>
                  {report.people.map((p) => (
                    <tr key={p.name}>
                      <td><span className="report-person"><UserAvatar name={p.name} />{p.name}</span></td>
                      <td>
                        <span className="report-track" role="img" aria-label={`${p.open - p.late} no prazo, ${p.late} atrasadas`}>
                          {p.open > p.late && <span className="on-time" title={`${p.open - p.late} no prazo ou sem prazo`} style={{ width: `${((p.open - p.late) / busiest) * 100}%` }} />}
                          {p.late > 0 && <span className="late" title={plural(p.late, 'atrasada', 'atrasadas')} style={{ width: `${(p.late / busiest) * 100}%` }} />}
                        </span>
                      </td>
                      <td>{p.open}</td>
                      <td className={p.late ? 'late' : 'none'}>{p.late}</td>
                      <td className={p.delivered ? undefined : 'none'}>{p.delivered}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </>
  )
}
