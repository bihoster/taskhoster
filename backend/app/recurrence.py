"""Tarefas que se repetem. A proxima so nasce quando a atual termina, entao nao precisa de agendador."""

from calendar import monthrange
from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import security
from app.appearance import zone_of
from app.models import BoardColumn, ChecklistItem, Task, TaskLabel, User

NAMES = {"diaria": "todo dia", "semanal": "toda semana", "quinzenal": "a cada 15 dias", "mensal": "todo mês"}
DAYS = {"diaria": 1, "semanal": 7, "quinzenal": 14}


def _step(due: date, recurrence: str, times: int) -> date:
    if recurrence in DAYS:
        return due + timedelta(days=DAYS[recurrence] * times)
    year, month = divmod(due.year * 12 + due.month - 1 + times, 12)
    last = monthrange(year, month + 1)[1]
    # Quem vence no ultimo dia do mes continua no ultimo dia
    end = (due + timedelta(days=1)).day == 1
    return date(year, month + 1, last if end else min(due.day, last))


def next_due(due: date | None, recurrence: str, today: date) -> date:
    """O primeiro vencimento depois do atual que ainda nao passou."""
    if not due:
        return _step(today, recurrence, 1)
    times = 1
    while _step(due, recurrence, times) < today:
        times += 1
    return _step(due, recurrence, times)


def finished(db: Session, task: Task) -> bool:
    last = db.scalar(select(BoardColumn.id).where(BoardColumn.project_id == task.project_id, BoardColumn.removed.is_not(True))
                     .order_by(BoardColumn.position.desc()).limit(1))
    return bool(task.done) or task.column_id == last


def create_next(db: Session, user: User, workspace_id: int, task: Task, column_id: int, position: int) -> None:
    """Cria a proxima e passa a repeticao para ela: concluir a antiga de novo nao duplica."""
    due = next_due(task.due, task.recurrence, datetime.now(zone_of(db)[1]).date())
    fields = ("project_id", "lane_id", "title", "description", "assignee_id", "priority", "kind", "cover", "requester",
              "parent_id", "recurrence", "points")
    following = Task(column_id=column_id, position=position, due=due,
                     start=task.start + (due - task.due) if task.start and task.due else None,
                     **{name: getattr(task, name) for name in fields})
    db.add(following)
    db.flush()
    for label_id in db.scalars(select(TaskLabel.label_id).where(TaskLabel.task_id == task.id)):
        db.add(TaskLabel(task_id=following.id, label_id=label_id))
    for item in db.scalars(select(ChecklistItem).where(ChecklistItem.task_id == task.id, ChecklistItem.removed.is_(False))
                           .order_by(ChecklistItem.id)):
        db.add(ChecklistItem(task_id=following.id, text=item.text))
    task.recurrence = None
    security.audit(db, user, "tarefa_criada", f"TH-{following.id}", workspace_id=workspace_id, task_id=following.id,
                   detail=f"criou a tarefa pela repetição de TH-{task.id}")
    security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace_id, task_id=task.id,
                   detail=f"criou a próxima repetição: TH-{following.id}, para {due.strftime('%d/%m/%Y')}")
