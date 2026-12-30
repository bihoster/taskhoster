"""O que acontece sozinho quando uma tarefa entra numa coluna."""

from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import security
from app.appearance import zone_of
from app.membership import sees_project, takes_part
from app.models import Automation, BoardColumn, Task, User
from app.notifications import notify


def apply(db: Session, actor: User, workspace_id: int, task: Task, skip: set[str] = frozenset()) -> None:
    """Aplica a regra da coluna onde a tarefa esta. `skip` sao os campos que a pessoa escolheu na mesma acao."""
    rule = db.scalar(select(Automation).where(Automation.column_id == task.column_id))
    if not rule or task.archived:
        return
    column = db.get(BoardColumn, task.column_id).name
    changes: list[tuple[str, object, str]] = []
    if rule.assignee_id and takes_part(db, workspace_id, rule.assignee_id) and sees_project(db, task.project_id, rule.assignee_id):
        person = db.get(User, rule.assignee_id)
        if person.active:
            # A automacao inclui a pessoa, sem tirar quem ja estava
            ids = task.assignee_ids if person.id in task.assignee_ids else [*task.assignee_ids, person.id]
            changes.append(("assignee_ids", ids, f"incluiu {person.name} como respons\u00e1vel"))
    if rule.priority:
        changes.append(("priority", rule.priority, f"mudou a prioridade de {task.priority} para {rule.priority}"))
    if rule.due_days is not None:
        due = datetime.now(zone_of(db)[1]).date() + timedelta(days=rule.due_days)
        changes.append(("due", due, f"mudou o prazo para {due:%d/%m/%Y}"))

    plain = lambda v: v.isoformat() if isinstance(v, date) else v
    for field, value, detail in changes:
        before = getattr(task, field)
        if field in skip or before == value:
            continue
        setattr(task, field, value)
        if field == "assignee_ids":
            notify(db, db.get(User, rule.assignee_id), actor, task,
                   f'moveu TH-{task.id} "{task.title}" para "{column}" e ela passou para voc\u00ea', "assigned")
        security.audit(db, actor, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace_id, task_id=task.id,
                       detail=f'pela automa\u00e7\u00e3o de "{column}": {detail}',
                       undo={"type": "task", "task_id": task.id, "field": field, "before": plain(before), "after": plain(value)})
