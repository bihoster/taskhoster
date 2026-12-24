"""Entregas, atrasos e carga por pessoa, so das areas de que a pessoa participa.

Sem a permissao de ver a equipe numa area, so entram as tarefas da propria pessoa naquela area."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import access, security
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

    query = (select(Task, Project.workspace_id)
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
    mine = select(Membership.workspace_id).where(Membership.user_id == user.id)
    if workspace_id is not None:
        mine = mine.where(Membership.workspace_id == workspace_id)
    areas = set(db.scalars(mine))
    team = {a for a in areas if access.can(db, user, "relatorios.equipe", a)}

    load: dict[int | None, dict] = {}
    totals = {"delivered": 0, "delivered_before": 0, "late": 0, "soon": 0, "later": 0, "no_due": 0}

    def person(task: Task) -> dict:
        return load.setdefault(task.assignee_id, {"name": names.get(task.assignee_id, "Sem respons\u00e1vel"),
                                                  "open": 0, "late": 0, "delivered": 0})

    for task, area in db.execute(query):
        if area not in team and task.assignee_id != user.id:
            continue
        if task.done or task.column_id in last:
            if not task.done_at:
                continue
            day = task.done_at.replace(tzinfo=timezone.utc).astimezone(zone).date()
            week = day - timedelta(days=day.weekday())
            if week in weeks:
                weeks[week] += 1
            if day > today - timedelta(days=7):
                totals["delivered"] += 1
                person(task)["delivered"] += 1
            elif day > today - timedelta(days=14):
                totals["delivered_before"] += 1
        elif not task.archived:
            row = person(task)
            row["open"] += 1
            when = "no_due" if not task.due else "late" if task.due < today else "soon" if task.due <= today + timedelta(days=7) else "later"
            totals[when] += 1
            row["late"] += when == "late"
    people = sorted(load.values(), key=lambda p: (-p["open"], -p["delivered"], p["name"]))
    return {**totals, "open": sum(p["open"] for p in people), "team": bool(team), "partial": bool(team) and team != areas,
            "weeks": [{"start": start, "done": done} for start, done in weeks.items()], "people": people}
