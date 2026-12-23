"""Medidas e agrupamentos dos Analiticos, contados sobre os registros que a pessoa ja pode ver.

Os nomes `collection` e `report` vem do painel do BIHoster; aqui significam area e tarefa.
"""

from collections import Counter
from datetime import date, datetime, timedelta
from typing import Literal

Metric = Literal["events", "people", "logins", "logins_blocked", "tasks_created", "comments", "changes"]
GroupBy = Literal["none", "day", "hour", "weekday", "action", "entity", "user", "collection", "report"]

METRIC_LABELS = {"events": "Eventos", "people": "Pessoas ativas", "logins": "Entradas", "logins_blocked": "Entradas recusadas",
                 "tasks_created": "Tarefas criadas", "comments": "Comentários", "changes": "Alterações"}
_ACTIONS = {"logins": {"entrou"}, "logins_blocked": {"entrada_recusada"}, "tasks_created": {"tarefa_criada"},
            "comments": {"comentario"}}
_NOT_CHANGES = {"entrou", "saiu", "entrada_recusada"}

_GROUPS = {"day", "hour", "weekday", "action", "entity", "user", "collection", "report"}
GROUPS_BY_TYPE = {"stat": {"none"}, "line": {"day", "hour", "weekday"}, "bars": _GROUPS,
                  "donut": _GROUPS - {"day", "hour"}, "table": _GROUPS}
WEEKDAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"]
MAX_DAYS = 366


class QueryError(ValueError):
    pass


def check_combination(metric: str, group_by: str) -> None:
    """Todas as combinacoes servem; existe porque o painel copiado confere."""


def of_metric(rows: list, metric: str) -> list:
    if metric == "changes":
        return [r for r in rows if r.action not in _NOT_CHANGES]
    return [r for r in rows if metric not in _ACTIONS or r.action in _ACTIONS[metric]]


def measure(rows: list, metric: str) -> int:
    return len({r.user_id for r in rows if r.user_id is not None}) if metric == "people" else len(rows)


def days(rows: list, first: date | None, last: date | None, today: date) -> list[date]:
    last = last or today
    first = first or min((r.local.date() for r in rows), default=today)
    first = max(first, last - timedelta(days=MAX_DAYS - 1))
    return [first + timedelta(days=n) for n in range((last - first).days + 1)]


def group(rows: list, metric: str, group_by: str, limit: int, first: date | None, last: date | None,
          now: datetime) -> list[dict]:
    """Linhas {key, label, value}. As de tempo saem completas e em ordem; as outras, as maiores primeiro."""
    key_of = {
        "day": lambda r: r.local.date().isoformat(), "hour": lambda r: str(r.local.hour),
        "weekday": lambda r: str(r.local.weekday()), "action": lambda r: r.action, "entity": lambda r: r.entity,
        "user": lambda r: None if r.user_id is None else str(r.user_id),
        "collection": lambda r: None if r.workspace_id is None else str(r.workspace_id),
        "report": lambda r: None if r.entity_task is None else str(r.entity_task),
    }[group_by]
    label_of = {"action": lambda r: r.action_label, "entity": lambda r: r.entity_label,
                "user": lambda r: r.user_name or r.user_email, "collection": lambda r: r.workspace_name,
                "report": lambda r: f"TH-{r.entity_task}"}.get(group_by)
    buckets: dict[str, list] = {}
    for row in rows:
        key = key_of(row)
        if key is not None:
            buckets.setdefault(key, []).append(row)
    value = lambda key: measure(buckets.get(key, []), metric)
    if group_by == "day":
        return [{"key": d.isoformat(), "label": d.isoformat(), "value": value(d.isoformat())}
                for d in days(rows, first, last, now.date())]
    if group_by == "hour":
        return [{"key": str(h), "label": f"{h}h", "value": value(str(h))} for h in range(24)]
    if group_by == "weekday":
        return [{"key": str(n), "label": name, "value": value(str(n))} for n, name in enumerate(WEEKDAYS)]
    counts = Counter({key: value(key) for key in buckets})
    return [{"key": key, "label": label_of(buckets[key][0]) or key, "value": n} for key, n in counts.most_common(limit)]
