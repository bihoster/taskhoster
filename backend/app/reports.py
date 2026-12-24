"""Entregas, atrasos e carga por pessoa, so das areas de que a pessoa participa."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import security
from app.appearance import zone_of
from app.db import get_db
from app.models import BoardColumn, Membership, Project, Task, User, Workspace

router = APIRouter(prefix="/api/reports")
WEEKS = 8


@router.get("")
def report(workspace_id: int | None = None, user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    zone = zone_of(db)[1]
    today = datetime.now(zone).date()
    monday = today - timedelta(days=today.weekday())
    weeks = {monday - timedelta(weeks=i): 0 for i in reversed(range(WEEKS))}

    query = (select(Task)
             .join(Project, Project.id == Task.project_id)
             .join(Workspace, Workspace.id == Project.workspace_id)
             .join(Membership, (Membership.workspace_id == Workspace.id) & (Membership.user_id == user.id))
             .where(Workspace.archived.is_not(True), Project.archived.is_not(True)))
    if workspace_id is not None:
        # Area de que nao participa simplesmente nao traz nada
        query = query.where(Workspace.id == workspace_id)
    # Quem esta na ultima coluna do projeto ja terminou
    positions = select(BoardColumn.project_id, func.max(BoardColumn.position).label("position")) \
        .where(BoardColumn.removed.is_not(True)).group_by(BoardColumn.project_id).subquery()
    last = set(db.scalars(select(BoardColumn.id).join(
        positions, (positions.c.project_id == BoardColumn.project_id) & (positions.c.position == BoardColumn.position))
        .where(BoardColumn.removed.is_not(True))))

    names = dict(db.execute(select(User.id, User.name)).all())
    load: dict[int | None, dict] = {}
    delivered = 0
    for task in db.scalars(query):
        if task.done or task.column_id in last:
            if not task.done_at:
                continue
            day = task.done_at.replace(tzinfo=timezone.utc).astimezone(zone).date()
            week = day - timedelta(days=day.weekday())
            if week in weeks:
                weeks[week] += 1
            delivered += day > today - timedelta(days=7)
        elif not task.archived:
            person = load.setdefault(task.assignee_id, {"name": names.get(task.assignee_id, "Sem responsável"), "open": 0, "late": 0})
            person["open"] += 1
            person["late"] += bool(task.due and task.due < today)
    people = sorted(load.values(), key=lambda p: (-p["open"], p["name"]))
    return {"delivered": delivered, "open": sum(p["open"] for p in people), "late": sum(p["late"] for p in people),
            "weeks": [{"start": start, "done": done} for start, done in weeks.items()], "people": people}
