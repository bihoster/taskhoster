"""Busca de tarefas da barra do topo, so nas areas de que a pessoa participa."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app import security
from app.db import get_db
from app.membership import areas_of, open_projects
from app.models import Project, Task, User, Workspace
from app.schemas import SearchResult

router = APIRouter(prefix="/api/search")


@router.get("", response_model=list[SearchResult])
def search(q: str = Query(min_length=1, max_length=100), user: User = Depends(security.current_user),
           db: Session = Depends(get_db)):
    term = q.strip()
    # Aceita o codigo da tarefa (TH-12) ou um pedaco do titulo
    found = Task.title.icontains(term, autoescape=True)
    code = term.upper().removeprefix("TH-")
    if code.isdecimal() and len(code) < 10:
        found = or_(found, Task.id == int(code))
    rows = db.execute(
        select(Task, Project, Workspace.name)
        .join(Project, Project.id == Task.project_id)
        .join(Workspace, Workspace.id == Project.workspace_id)
        .where(found, Workspace.id.in_(areas_of(user.id)), Task.project_id.in_(open_projects(user.id)), Workspace.archived.is_not(True), Project.archived.is_not(True)).order_by(Task.id.desc()).limit(10)
    )
    return [{"workspace_id": project.workspace_id, "project_id": project.id, "task_id": task.id,
             "title": task.title, "area": area} for task, project, area in rows]
