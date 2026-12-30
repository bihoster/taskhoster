export type User = { id: number; email: string; name: string; is_admin: boolean; active: boolean; created_at: string; google?: boolean; portal?: string | null; picture_url?: string | null; invited?: boolean; via_groups?: string[] }

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  // Arquivo vai como formulario; o cabecalho proprio e exigido pelo servidor no envio
  const file = body instanceof FormData
  const response = await fetch(`/api${path}`, {
    method,
    headers: file ? { 'X-Taskhoster': '1' } : body ? { 'Content-Type': 'application/json' } : undefined,
    body: file ? body : body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) {
    const detail = (await response.json().catch(() => null))?.detail
    // Erro de validacao vem como lista; para a pessoa basta um aviso
    throw new ApiError(response.status, typeof detail === 'string' ? detail : 'Confira os dados e tente de novo')
  }
  return (response.status === 204 ? undefined : await response.json()) as T
}

export type Workspace = {
  id: number; name: string; description?: string | null; color?: string | null; symbol?: string | null; icon_url?: string | null; archived?: boolean; public?: boolean | null
}

export type Priority = 'Alta' | 'Média' | 'Baixa'
export type ReportPerson = { id: number; name: string; open: number; late: number; delivered: number; on_time: number; delivered_late: number }
export type ReportProject = { id: number; name: string; area: string; total: number; done: number; open: number; late: number; delivered: number }
export type ReportTask = {
  task_id: number
  title: string
  priority: string
  status: 'done' | 'done_late' | 'late' | 'soon' | 'later' | 'no_due'
  workspace_id: number
  project_id: number
  area: string
  project: string
  column: string
  assignee: string
  due: string | null
  done_day: string | null
}
export type Report = {
  // Ve a equipe; `partial` quando e so em parte das areas somadas
  team: boolean
  partial: boolean
  today: string
  options: {
    areas: { id: number; name: string }[]
    projects: { id: number; name: string; area_id: number; area: string }[]
    people: { id: number; name: string }[]
  }
  summary: {
    delivered: number
    delivered_before: number | null
    on_time: number
    delivered_late: number
    created: number
    open: number
    late: number
    soon: number
    later: number
    no_due: number
  }
  bucket: 'day' | 'week' | 'month'
  series: { start: string; delivered: number; created: number }[]
  columns: { name: string; open: number }[]
  projects: ReportProject[]
  people: ReportPerson[]
  tasks: ReportTask[]
}
export type MyTask = { assignees?: string[];
  task_id: number
  title: string
  due: string | null
  priority: string
  column: string
  workspace_id: number
  project_id: number
  area: string
  project: string
}
export type Project = { id: number; name: string; tasks?: number; description?: string | null; restricted?: boolean; keys?: string[]; manage?: boolean; created_at?: string; folder_id?: number | null; open?: number; overdue?: number; next_due?: string | null; situation?: Situation; owner_id?: number | null; responsibles?: Responsible[]; edit?: boolean; seconds?: number }
export type Situation = 'planejado' | 'andamento' | 'manutencao' | 'pausado' | 'encerrado'
export type Responsible = { id: number; name: string; picture_url?: string | null }
export type Folder = { id: number; name: string; restricted: boolean; manage: boolean }
export type Column = { id: number; name: string; timed?: boolean }
export type Lane = Column
export type Task = {
  id: number
  recurrence?: string | null
  points?: number | null
  sprint_id?: number | null
  column_id: number
  lane_id: number | null
  title: string
  description: string
  assignee_ids: number[]
  due: string | null
  priority: Priority
  comments?: number
  files?: number
  kind?: Kind
  requester?: string | null
  start?: string | null
  parent_id?: number | null
  depends?: number[]
  created_at?: string
  done?: boolean
  archived?: boolean
  label_ids?: number[]
  check_done?: number
  check_total?: number
  seconds?: number
  running?: boolean
}
export type Kind = 'Tarefa' | 'Bug' | 'História'
export type Label = { id: number; name: string; color: string }
export type CheckItem = { id: number; text: string; done: boolean }
export type CheckList = { id: number; name: string; items: CheckItem[] }
/** Grava uma mudanca da tarefa aberta e recarrega o que mudou */
export type Act = (path: string, method: string, body?: unknown) => Promise<boolean>
export type Entry = { who: string; what: string; at: string }
export type TaskChange = Partial<Omit<Task, 'id'>> & { before_id?: number | null }
// Na alteracao em lote, o que muda pode depender de cada tarefa
export type BulkChange = TaskChange | ((task: Task) => TaskChange)
export type Attachment = { id: number; name: string; size: number }
export type Comment = { id: number; who: string; body: string; at: string; mine?: boolean; edited?: boolean }
export type Notice = {
  kind?: 'late' | 'soon' | null
  id: number
  text: string
  read: boolean
  at: string
  workspace_id: number
  project_id: number
  task_id: number
}
export type AuditRow = {
  id: number
  at: string
  who: string
  area: string | null
  action: string
  target: string
  detail: string | null
  hidden: boolean
}
export type AuditOptions = { areas: Workspace[]; people: string[]; actions: string[] }
export type SearchResult = { workspace_id: number; project_id: number; task_id: number; title: string; area: string }
export type Access = { system: string[]; areas: Record<string, string[]> }
export type Group = { id: number; name: string; is_default: boolean; members: number[]; areas: number[] }
export type Person = { id: number; name: string; email: string }
export type PermissionItem = { key: string; label: string; description: string; scope: 'area' | 'system' }
export type GrantRow = { key: string; workspace_id: number | null }
export type Grants = { direct: GrantRow[]; inherited: (GrantRow & { group: string })[] }
export type Rule = { id: number; column_id: number; assignee_id: number | null; priority: Task['priority'] | null; due_days: number | null }
export type SprintResult = { planned_tasks: number; done_tasks: number; planned_points: number; done_points: number }
export type Sprint = { id: number; name: string; goal: string; start: string; end: string; active: boolean; closed_at?: string | null; result?: SprintResult | null }
export const POINTS = [1, 2, 3, 5, 8, 13]
export type SprintReportRow = {
  id: number; name: string; goal: string; start: string; end: string; closed: string | null; project: string; area: string
  planned_tasks: number; done_tasks: number; planned_points: number; done_points: number; unsized: number
  days: { day: string; ideal: number; left: number | null }[]
}
