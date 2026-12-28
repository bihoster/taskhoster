import { useEffect, useMemo, useState } from 'react'
import { getAuditOptions, type AuditFilters, type AuditOptions } from '../api/audit.ts'
import AuditAnalytics from '../components/audit/AuditAnalytics.tsx'
import AuditFiltersBar from '../components/audit/AuditFilters.tsx'
import FilterFold from '../components/FilterFold.tsx'
import { PERIOD_OPTIONS } from '../utils/auditPeriod.ts'
import AuditTable from '../components/audit/AuditTable.tsx'
import PageTitle from '../components/PageTitle.tsx'
import { DEFAULT_FILTERS, toggleFilter, type AuditFilterState } from '../utils/auditFilterState.ts'
import { periodRange } from '../utils/auditPeriod.ts'

const TABS = [
  { key: 'records', label: 'Registros', icon: 'table_rows' },
  { key: 'analytics', label: 'Analíticos', icon: 'monitoring' },
] as const
const TIMEZONE = 'America/Sao_Paulo'

/** Igual a do BIHoster: registros e analiticos com os mesmos filtros. Mudar o painel pede permissao. */
export default function Audit({ canEditDashboard }: { canEditDashboard: boolean }) {
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('records')
  const [filterState, setFilterState] = useState<AuditFilterState>(DEFAULT_FILTERS)
  const [options, setOptions] = useState<AuditOptions | null>(null)

  useEffect(() => {
    // Sem as opcoes os seletores ficam so com "Todas"; a tabela continua funcionando
    getAuditOptions().then(setOptions).catch(() => undefined)
  }, [])

  const filters = useMemo<AuditFilters>(() => {
    const numbers = (values: string[]) => (values.length ? values.map(Number) : undefined)
    return {
      ...periodRange(filterState.period, TIMEZONE, { from: filterState.customFrom, to: filterState.customTo }),
      user_id: numbers(filterState.userIds),
      action: filterState.actions.length ? filterState.actions : undefined,
      entity: filterState.entities.length ? filterState.entities : undefined,
      workspace_id: numbers(filterState.workspaceIds),
      report_id: numbers(filterState.reportIds),
    }
  }, [filterState])

  return (
    <>
      <PageTitle icon="fact_check"
        subtitle={`Histórico de ações no sistema: acessos, mudanças e o que aconteceu em cada tarefa. Horários no fuso ${TIMEZONE}. Estes registros não podem ser alterados.`}>
        Auditoria
      </PageTitle>
      <div className="settings-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={`settings-tab ${tab === t.key ? 'settings-tab-active' : ''}`}>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>
      <FilterFold summary={PERIOD_OPTIONS.find((o) => o.value === filterState.period)!.label}
        active={[filterState.userIds, filterState.actions, filterState.entities, filterState.workspaceIds, filterState.reportIds].some((v) => v.length > 0)}>
        <AuditFiltersBar value={filterState} options={options} onChange={setFilterState} />
      </FilterFold>
      <div role="tabpanel">
        {tab === 'records' ? (
          <AuditTable filters={filters} timezone={TIMEZONE} people={options?.users}
            onFilterBy={(patch) => setFilterState((current) => ({ ...current, ...patch }))} />
        ) : (
          <AuditAnalytics options={options} filters={filters} canCreate={canEditDashboard} canEdit={canEditDashboard} canDelete={canEditDashboard}
            onFilterBy={(patch) => setFilterState((current) => toggleFilter(current, patch))} />
        )}
      </div>
    </>
  )
}
