import type { DashboardWidget } from "../../../api/audit";
import { defaultTitle } from "./widgetCatalog";

/** Icone, nome e destaque de cada cartao */
export const STAT_META: Record<string, { icon: string; label: string; danger?: boolean }> = {
  events: { icon: "list_alt", label: "Eventos" },
  active_users: { icon: "group", label: "Pessoas ativas" },
  logins_ok: { icon: "login", label: "Entradas" },
  logins_blocked: { icon: "lock", label: "Entradas recusadas", danger: true },
  tasks_created: { icon: "add_task", label: "Tarefas criadas" },
};

/** Titulo de cada fonte quando o visual nao tem um titulo proprio */
export const SOURCE_TITLES: Record<string, string> = {
  by_day: "Eventos por dia",
  by_action: "Ações mais frequentes",
  by_hour: "Horário de pico",
  top_users: "Pessoas mais ativas",
  top_collections: "Áreas com mais atividade",
  top_reports: "Tarefas mais movimentadas",
  login_methods: "Logins por metodo",
};

export function widgetTitle(widget: DashboardWidget): string {
  if (widget.title) return widget.title;
  // Visual personalizado sem titulo: "Eventos por acao"
  if (widget.query) return defaultTitle(widget.query.metric, widget.query.group_by);
  return (widget.type === "stat" ? STAT_META[widget.source]?.label : SOURCE_TITLES[widget.source]) || widget.source;
}
