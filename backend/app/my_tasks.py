"""O que ainda nao terminou em todas as areas da pessoa. Quem tem a permissao de ver a equipe tambem ve o dos outros."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app import access, security
from app.db import get_db
from app.models import BoardColumn, Membership, Project, Task, User, Workspace
from app.schemas import MyTask

router = APIRouter(prefix="/api/my-tasks")


@router.get("", response_model=list[MyTask])
def mine(scope: Literal["mine", "all", "unassigned"] = "mine",
         user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    wanted = Task.assignee_id == user.id
    if scope != "mine":
        areas = db.scalars(select(Membership.workspace_id).where(Membership.user_id == user.id))
        team = [area for area in areas if access.can(db, user, "relatorios.equipe", area)]
        if not team:
            raise HTTPException(403, "Você não tem a permissão “Ver a equipe”")
        # Em "todas", as proprias continuam aparecendo mesmo nas areas em que a pessoa nao ve a equipe
        wanted = or_(wanted, Workspace.id.in_(team)) if scope == "all" else \
            Task.assignee_id.is_(None) & Workspace.id.in_(team)
    # Quem esta na ultima coluna do projeto ja terminou
    last = select(BoardColumn.project_id, func.max(BoardColumn.position).label("position")) \
        .where(BoardColumn.removed.is_not(True)).group_by(BoardColumn.project_id).subquery()
    rows = db.execute(
        select(Task, Project, Workspace.name, BoardColumn.name, User.name)
        .join(Project, Project.id == Task.project_id)
        .join(Workspace, Workspace.id == Project.workspace_id)
        .join(Membership, (Membership.workspace_id == Workspace.id) & (Membership.user_id == user.id))
        .join(BoardColumn, BoardColumn.id == Task.column_id)
        .join(last, last.c.project_id == Project.id)
        .outerjoin(User, User.id == Task.assignee_id)
        .where(wanted, Task.done.is_not(True), Task.archived.is_not(True),
               Project.archived.is_not(True), Workspace.archived.is_not(True), BoardColumn.position < last.c.position)
        .order_by(Task.due.is_(None), Task.due, Task.id)
    )
    return [{"task_id": task.id, "title": task.title, "due": task.due, "priority": task.priority, "column": column,
             "workspace_id": project.workspace_id, "project_id": project.id, "area": area, "project": project.name, "assignee": assignee}
            for task, project, area, column, assignee in rows]
