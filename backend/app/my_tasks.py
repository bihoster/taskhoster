"""Tudo que esta com a pessoa e ainda nao terminou, de todas as areas de que ela participa."""

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import security
from app.db import get_db
from app.models import BoardColumn, Membership, Project, Task, User, Workspace
from app.schemas import MyTask

router = APIRouter(prefix="/api/my-tasks")


@router.get("", response_model=list[MyTask])
def mine(user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    # Quem esta na ultima coluna do projeto ja terminou
    last = select(BoardColumn.project_id, func.max(BoardColumn.position).label("position")) \
        .where(BoardColumn.removed.is_not(True)).group_by(BoardColumn.project_id).subquery()
    rows = db.execute(
        select(Task, Project, Workspace.name, BoardColumn.name)
        .join(Project, Project.id == Task.project_id)
        .join(Workspace, Workspace.id == Project.workspace_id)
        .join(Membership, (Membership.workspace_id == Workspace.id) & (Membership.user_id == user.id))
        .join(BoardColumn, BoardColumn.id == Task.column_id)
        .join(last, last.c.project_id == Project.id)
        .where(Task.assignee_id == user.id, Task.done.is_not(True), Task.archived.is_not(True),
               Project.archived.is_not(True), Workspace.archived.is_not(True), BoardColumn.position < last.c.position)
        .order_by(Task.due.is_(None), Task.due, Task.id)
    )
    return [{"task_id": task.id, "title": task.title, "due": task.due, "priority": task.priority, "column": column,
             "workspace_id": project.workspace_id, "project_id": project.id, "area": area, "project": project.name}
            for task, project, area, column in rows]
