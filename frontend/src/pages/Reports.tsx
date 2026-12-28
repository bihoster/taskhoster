import { useEffect, useRef, useState } from 'react'
import { api, type Report, type ReportTask } from '../api.ts'
import { BarList, Donut, LineChart } from '../components/audit/charts.tsx'
import Icon from '../components/Icon.tsx'
import MultiSelect from '../components/MultiSelect.tsx'
import FilterFold from '../components/FilterFold.tsx'
import PageTitle from '../components/PageTitle.tsx'
import SprintReport from '../components/SprintReport.tsx'
import SavedFilters from '../components/SavedFilters.tsx'
import UserAvatar from '../components/UserAvatar.tsx'
import { day } from '../format.ts'
import { keep, useAutoRefresh } from '../hooks/useAutoRefresh.ts'
import { PERIOD_OPTIONS, periodRange, type AuditPeriod } from '../utils/auditPeriod.ts'

type Focus = '' | 'delivered' | 'done_late' | 'open' | 'late' | 'soon' | 'later' | 'no_due' | 'created'
type Filters = { period: AuditPeriod; from: string; to: string; areas: string[]; projects: string[]; people: string[] }

const START: Filters = { period: '30d', from: '', to: '', areas: [], projects: [], people: [] }
const KEY = 'th_report_filters'
const PAGE = 25

const STATUS: Record<ReportTask['status'], string> = {
  done: 'Entregue', done_late: 'Entregue com atraso', late: 'Atrasada', soon: 'Vence em 7 dias', later: 'No prazo', no_due: 'Sem prazo',
}
const FOCUS: Record<Exclude<Focus, '' | 'created'>, [name: string, match: (t: ReportTask) => boolean]> = {
  delivered: ['Entregues', (t) => !!t.done_day],
  done_late: ['Entregues com atraso', (t) => t.status === 'done_late'],
  open: ['Abertas', (t) => !t.done_day && t.status !== 'done'],
  late: ['Atrasadas', (t) => t.status === 'late'],
  soon: ['Vencem em 7 dias', (t) => t.status === 'soon'],
  later: ['Vencem depois', (t) => t.status === 'later'],
  no_due: ['Sem prazo', (t) => t.status === 'no_due'],
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '-')
const short = (iso: string) => day(iso).slice(0, 5)

// Os filtros escolhidos, do jeito que o servidor espera
function search(filters: Filters) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(periodRange(filters.period, undefined, filters))) if (value) query.set(key, value)
  filters.areas.forEach((id) => query.append('workspace_id', id))
  filters.projects.forEach((id) => query.append('project_id', id))
  filters.people.forEach((id) => query.append('person_id', id))
  return query.toString()
}

// Os filtros sobrevivem a ida ate o quadro para ver uma tarefa
function saved(): Filters {
  try {
    return { ...START, ...JSON.parse(sessionStorage.getItem(KEY) ?? '{}') }
  } catch {
    return START
  }
}

// Ultimo dia do intervalo que comeca em `start`
function bucketEnd(start: string, size: Report['bucket']) {
  const [y, m, d] = start.split('-').map(Number)
  const end = size === 'month' ? new Date(Date.UTC(y, m, 0)) : new Date(Date.UTC(y, m - 1, d + (size === 'week' ? 6 : 0)))
  return end.toISOString().slice(0, 10)
}

function Stat({ icon, label, value, hint, danger, pressed, onClick }: {
  icon: string; label: string; value: number | string; hint: string; danger?: boolean; pressed: boolean; onClick: () => void
}) {
  return (
    <button type="button" className={`audit-stat report-stat${danger ? ' audit-stat-danger' : ''}`} aria-pressed={pressed} onClick={onClick}>
      <span className="audit-stat-icon"><Icon name={icon} size={22} /></span>
      <span>
        <span className="audit-stat-value">{value}</span>
        <span className="audit-stat-label">{label}</span>
        <span className="report-hint">{hint}</span>
      </span>
    </button>
  )
}

/** Barra de duas partes: o que esta bem e o que atrasou. */
function Split({ good, bad, max, goodName, badName }: { good: number; bad: number; max: number; goodName: string; badName: string }) {
  return (
    <span className="report-track" role="img" aria-label={`${good} ${goodName}, ${bad} ${badName}`}>
      {good > 0 && <span className="on-time" title={`${good} ${goodName}`} style={{ width: `${(good / max) * 100}%` }} />}
      {bad > 0 && <span className="late" title={`${bad} ${badName}`} style={{ width: `${(bad / max) * 100}%` }} />}
    </span>
  )
}

/** Investigacao das entregas e dos atrasos: filtra por periodo, area, projeto e pessoas. */
export default function Reports({ onOpen }: { onOpen: (task: ReportTask) => void }) {
  const [filters, setFilters] = useState(saved)
  const [report, setReport] = useState<Report>()
  const [error, setError] = useState('')
  const [focus, setFocus] = useState<Focus>('')
  const [bucket, setBucket] = useState('')
  const [series, setSeries] = useState<'delivered' | 'created'>('delivered')
  const [shown, setShown] = useState(PAGE)
  const list = useRef<HTMLElement>(null)
  // Conta as buscas automaticas; o relatorio e mais pesado que o quadro, entao sao mais espacadas
  const [tick, setTick] = useState(0)
  useAutoRefresh(() => setTick((n) => n + 1), 15000)

  const set = (change: Partial<Filters>) => {
    setFilters((now) => ({ ...now, ...change }))
    setBucket('')
    setShown(PAGE)
  }

  useEffect(() => {
    sessionStorage.setItem(KEY, JSON.stringify(filters))
    // A resposta de um filtro que ja mudou e descartada
    let current = true
    api<Report>(`/reports?${search(filters)}`)
      .then((found) => { if (current) { setReport(keep<Report | undefined>(found)); setError('') } })
      .catch((e: Error) => { if (current) setError(e.message) })
    return () => { current = false }
  }, [filters, tick])

  // Mostra na lista de baixo o que foi clicado em cima
  const drill = (next: Focus, at = '') => {
    const same = next === focus && at === bucket
    setFocus(same ? '' : next)
    setBucket(same ? '' : at)
    setShown(PAGE)
    if (!same) list.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const s = report?.summary
  const dirty = JSON.stringify(filters) !== JSON.stringify(START)
  const busiest = Math.max(1, ...(report?.people.map((p) => p.open) ?? []))
  const projects = report?.options.projects.filter((p) => !filters.areas.length || filters.areas.includes(String(p.area_id))) ?? []
  const inBucket = (t: ReportTask) => !bucket || (!!t.done_day && t.done_day >= bucket && t.done_day <= bucketEnd(bucket, report!.bucket))
  const rows = report?.tasks.filter((t) => (!focus || focus === 'created' || FOCUS[focus][1](t)) && inBucket(t)) ?? []
  const judged = s ? s.on_time + s.delivered_late : 0
  const periodName = PERIOD_OPTIONS.find((o) => o.value === filters.period)!.label.toLowerCase()
  const step = { day: 'dia', week: 'semana', month: 'mês' }[report?.bucket ?? 'day']

  const change = () => {
    if (!s || s.delivered_before === null) return periodName
    const diff = s.delivered - s.delivered_before
    return diff === 0 ? 'igual ao período anterior' : `${Math.abs(diff)} a ${diff > 0 ? 'mais' : 'menos'} que no período anterior`
  }

  return (
    <>
      <PageTitle icon="bar_chart" subtitle={report && !report.team
        ? 'Os seus números. Para ver a equipe é preciso a permissão “Ver relatórios da equipe”.'
        : report?.partial ? 'Da equipe onde você tem permissão; nas outras áreas, só os seus.'
          : 'Filtre por período, área, projeto ou pessoas. Clique num número para ver as tarefas.'}>Relatórios</PageTitle>

      <SavedFilters current={filters} canSave={dirty} onApply={(next) => { set({ ...START, ...next }); setFocus('') }} />

      <FilterFold summary={PERIOD_OPTIONS.find((o) => o.value === filters.period)!.label} active={dirty}>
        <div className="audit-filters">
          <div className="audit-selects">
            <label>
              Período
              <select className="input" value={filters.period} onChange={(e) => set({ period: e.target.value as AuditPeriod })}>
                {PERIOD_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
            {filters.period === 'custom' && (
              <>
                <label>De<input className="input" type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => set({ from: e.target.value })} /></label>
                <label>Até<input className="input" type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => set({ to: e.target.value })} /></label>
              </>
            )}
            <MultiSelect label="Área" selected={filters.areas} onChange={(areas) => set({ areas, projects: [] })}
              options={report?.options.areas.map((a) => ({ value: String(a.id), label: a.name })) ?? []} />
            <MultiSelect label="Projeto" emptyLabel="Todos" selected={filters.projects} onChange={(next) => set({ projects: next })}
              options={projects.map((p) => ({ value: String(p.id), label: p.name, hint: p.area }))} />
            <MultiSelect label="Pessoas" selected={filters.people} onChange={(people) => set({ people })}
              options={report?.options.people.map((p) => ({ value: String(p.id), label: p.name })) ?? []} />
          </div>
          <div className="report-actions">
            {dirty && <button type="button" className="btn btn-ghost" onClick={() => { set(START); setFocus('') }}>Limpar filtros</button>}
            <a className="btn btn-ghost" href={`/api/reports/export?${search(filters)}`} download><Icon name="download" size={16} />Exportar para Excel</a>
          </div>
        </div>
      </FilterFold>

      {error && <p className="auth-error" role="alert">{error}</p>}
      {report && s && (
        <>
          <div className="audit-stats">
            <Stat icon="task_alt" label="Entregues" value={s.delivered} hint={change()} pressed={focus === 'delivered' && !bucket} onClick={() => drill('delivered')} />
            <Stat icon="timer" label="Entregues no prazo" value={percent(s.on_time, judged)} pressed={focus === 'done_late'}
              hint={judged ? `${plural(s.delivered_late, 'entregue', 'entregues')} com atraso` : 'nenhuma entrega com prazo'} onClick={() => drill('done_late')} />
            <Stat icon="pending_actions" label="Abertas agora" value={s.open} hint={`${s.soon} vencem em 7 dias`} pressed={focus === 'open'} onClick={() => drill('open')} />
            <Stat icon="event_busy" label="Atrasadas agora" value={s.late} danger={s.late > 0} pressed={focus === 'late'}
              hint={s.open ? `${percent(s.late, s.open)} das abertas` : 'nada aberto'} onClick={() => drill('late')} />
          </div>

          <div className="report-panels">
            <section className="audit-panel">
              <div className="report-title">
                <h3>{series === 'delivered' ? 'Entregas' : 'Tarefas criadas'} por {step}</h3>
                <div className="segmented" role="group" aria-label="O que o gráfico mostra">
                  <button type="button" aria-pressed={series === 'delivered'} onClick={() => setSeries('delivered')}>Entregues</button>
                  <button type="button" aria-pressed={series === 'created'} onClick={() => setSeries('created')}>Criadas</button>
                </div>
              </div>
              <p className="audit-panel-hint">{plural(s.delivered, 'entregue', 'entregues')} e {plural(s.created, 'criada', 'criadas')} no período</p>
              <LineChart data={report.series.map((b) => ({ label: b.start, value: b[series] }))}
                formatLabel={(start) => (report.bucket === 'month' ? day(start).slice(3) : short(start))}
                describe={(n) => (series === 'delivered' ? plural(n, 'entrega', 'entregas') : plural(n, 'criada', 'criadas'))}
                onSelect={series === 'delivered' ? (start) => drill('delivered', start) : undefined} selected={bucket ? [bucket] : []} />
            </section>
            <section className="audit-panel">
              <h3>Prazos das abertas</h3>
              <Donut centerLabel="abertas" emptyText="Nenhuma tarefa aberta."
                onSelect={(key) => drill(key as Focus)} selected={['late', 'soon', 'later', 'no_due'].includes(focus) ? [focus] : []} parts={[
                  { key: 'late', label: 'Atrasadas', value: s.late, color: 'var(--color-danger)' },
                  { key: 'soon', label: 'Em 7 dias', value: s.soon, color: 'var(--color-warning)' },
                  { key: 'later', label: 'Depois', value: s.later, color: 'var(--color-primary-text)' },
                  { key: 'no_due', label: 'Sem prazo', value: s.no_due, color: 'var(--color-accent)' },
                ]} />
            </section>
          </div>

          <SprintReport query={search(filters)} tick={tick} />

          <div className="report-panels">
            <section className="audit-panel">
              <h3>Andamento dos projetos</h3>
              <p className="audit-panel-hint">Quanto de cada projeto já foi concluído, desde o início. Clique para ver só um.</p>
              {report.projects.length === 0 ? <p className="audit-empty">Nenhum projeto com tarefa neste filtro.</p> : (
                <div className="report-scroll">
                  <table className="report-table">
                    <thead><tr><th>Projeto</th><th>Concluído</th><th>Abertas</th><th>Atrasadas</th><th>Entregues</th></tr></thead>
                    <tbody>
                      {report.projects.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <button type="button" className="report-link" onClick={() => set({ projects: [String(p.id)] })}>
                              <strong>{p.name}</strong><small>{p.area}</small>
                            </button>
                          </td>
                          <td>
                            <span className="report-progress">
                              <span className="report-track" aria-hidden="true"><span className="on-time" style={{ width: percent(p.done, p.total) }} /></span>
                              {percent(p.done, p.total)}
                            </span>
                          </td>
                          <td>{p.open}</td>
                          <td className={p.late ? 'late' : 'none'}>{p.late}</td>
                          <td className={p.delivered ? undefined : 'none'}>{p.delivered}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            <section className="audit-panel">
              <h3>Onde as abertas estão</h3>
              {report.columns.length === 0 ? <p className="audit-empty">Nada aberto.</p>
                : <BarList items={report.columns.map((c) => ({ key: c.name, label: c.name, value: c.open }))} unit={(n) => plural(n, 'tarefa', 'tarefas')} />}
            </section>
          </div>

          <section className="audit-panel report-block">
            <h3>{report.team ? 'Pessoas' : 'Você'}</h3>
            {report.people.length === 0 ? <p className="audit-empty">Nada aberto nem entregue neste filtro.</p> : (
              <div className="report-scroll">
                <table className="report-table report-people">
                  <thead>
                    <tr>
                      <th>Pessoa</th>
                      <th><span className="report-key on-time" />No prazo<span className="report-key late" />Atrasadas</th>
                      <th>Abertas</th>
                      <th>Atrasadas</th>
                      <th>Entregues</th>
                      <th>Com atraso</th>
                      <th>No prazo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.people.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <button type="button" className="report-link report-person" onClick={() => set({ people: [String(p.id)] })}>
                            <UserAvatar name={p.name} />{p.name}
                          </button>
                        </td>
                        <td><Split good={p.open - p.late} bad={p.late} max={busiest} goodName="no prazo ou sem prazo" badName="atrasadas" /></td>
                        <td>{p.open}</td>
                        <td className={p.late ? 'late' : 'none'}>{p.late}</td>
                        <td className={p.delivered ? undefined : 'none'}>{p.delivered}</td>
                        <td className={p.delivered_late ? 'late' : 'none'}>{p.delivered_late}</td>
                        <td>{percent(p.on_time, p.on_time + p.delivered_late)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="audit-panel report-block" ref={list}>
            <div className="report-title">
              <h3>
                {focus && focus !== 'created' ? FOCUS[focus][0] : 'Tarefas'}
                {bucket && ` de ${short(bucket)}${report.bucket === 'day' ? '' : ` a ${short(bucketEnd(bucket, report.bucket))}`}`}
                <span className="report-count">{rows.length}</span>
              </h3>
              {(focus || bucket) && <button type="button" className="btn btn-ghost" onClick={() => drill('')}>Mostrar todas</button>}
            </div>
            {rows.length === 0 ? <p className="audit-empty">Nenhuma tarefa neste filtro.</p> : (
              <div className="report-scroll">
                <table className="report-table report-tasks">
                  <thead><tr><th>Tarefa</th><th>Projeto</th><th>Responsável</th><th>Situação</th><th>Prazo</th><th>Entregue em</th></tr></thead>
                  <tbody>
                    {rows.slice(0, shown).map((t) => (
                      <tr key={t.task_id}>
                        <td>
                          <button type="button" className="report-link" onClick={() => onOpen(t)}>
                            <strong>{t.title}</strong><small>TH-{t.task_id} · {t.column}</small>
                          </button>
                        </td>
                        <td>{t.project}</td>
                        <td>{t.assignee}</td>
                        <td><span className={`report-status ${t.status}`}>{STATUS[t.status]}</span></td>
                        <td>{t.due ? day(t.due) : '-'}</td>
                        <td>{t.done_day ? day(t.done_day) : '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {rows.length > shown && <button type="button" className="btn btn-ghost" onClick={() => setShown(shown + PAGE)}>Mostrar mais {Math.min(PAGE, rows.length - shown)}</button>}
          </section>
        </>
      )}
    </>
  )
}
