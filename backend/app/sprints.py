"""Sprints de um projeto: um ciclo com datas e objetivo. Um deles e o ativo."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import access, security
from app.db import get_db
from app.models import Sprint, Task, User, Workspace
from app.projects import _project
from app.workspaces import member_workspace

router = APIRouter(prefix="/api/workspaces/{workspace_id}/projects/{project_id}/sprints")


class SprintIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    goal: str = Field("", max_length=300)
    start: date
    end: date

    @field_validator("name", "goal")
    @classmethod
    def trim(cls, value: str) -> str:
        return value.strip()


class SprintPatch(SprintIn):
    # Sem vir no pedido, continua como esta
    active: bool | None = None


def _out(sprint: Sprint) -> dict:
    return {"id": sprint.id, "name": sprint.name, "goal": sprint.goal, "start": sprint.start,
            "end": sprint.end, "active": sprint.active}


def _all(db: Session, project_id: int) -> list[Sprint]:
    return list(db.scalars(select(Sprint).where(Sprint.project_id == project_id).order_by(Sprint.start, Sprint.id)))


def _check(data: SprintIn, others: list[Sprint]) -> None:
    if not data.name:
        raise HTTPException(422, "D\u00ea um nome ao sprint")
    if data.end < data.start:
        raise HTTPException(422, "O fim precisa ser depois do in\u00edcio")
    if any(s.name.lower() == data.name.lower() for s in others):
        raise HTTPException(409, "J\u00e1 existe um sprint com este nome")


def _find(db: Session, project_id: int, sprint_id: int) -> Sprint:
    sprint = db.get(Sprint, sprint_id)
    if not sprint or sprint.project_id != project_id:
        raise HTTPException(404, "Sprint n\u00e3o encontrado")
    return sprint


@router.get("")
def sprints(project_id: int, workspace: Workspace = Depends(member_workspace), db: Session = Depends(get_db)):
    return [_out(s) for s in _all(db, _project(db, workspace, project_id).id)]


@router.post("", status_code=201)
def new_sprint(project_id: int, data: SprintIn, workspace: Workspace = Depends(member_workspace),
               user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    project = _project(db, workspace, project_id)
    existing = _all(db, project.id)
    _check(data, existing)
    sprint = Sprint(project_id=project.id, name=data.name, goal=data.goal, start=data.start, end=data.end,
                    active=not any(s.active for s in existing))
    db.add(sprint)
    security.audit(db, user, "sprint_criado", f"{project.name}: {sprint.name} ({data.start:%d/%m} a {data.end:%d/%m})",
                   workspace_id=workspace.id)
    db.commit()
    return _out(sprint)


@router.patch("/{sprint_id}")
def change_sprint(project_id: int, sprint_id: int, data: SprintPatch, workspace: Workspace = Depends(member_workspace),
                  user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    project = _project(db, workspace, project_id)
    sprint = _find(db, project.id, sprint_id)
    others = [s for s in _all(db, project.id) if s.id != sprint.id]
    _check(data, others)
    sprint.name, sprint.goal, sprint.start, sprint.end = data.name, data.goal, data.start, data.end
    if data.active is not None:
        sprint.active = data.active
        if data.active:
            for other in others:
                other.active = False
    security.audit(db, user, "sprint_alterado", f"{project.name}: {sprint.name}{' (ativo)' if sprint.active else ''}",
                   workspace_id=workspace.id)
    db.commit()
    return _out(sprint)


@router.delete("/{sprint_id}", status_code=204)
def delete_sprint(project_id: int, sprint_id: int, workspace: Workspace = Depends(member_workspace),
                  user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    project = _project(db, workspace, project_id)
    sprint = _find(db, project.id, sprint_id)
    # Cada tarefa que sai fica registrada no proprio historico; a tarefa em si continua
    for task in db.scalars(select(Task).where(Task.sprint_id == sprint.id)):
        task.sprint_id = None
        security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                       detail=f'saiu do sprint "{sprint.name}", que foi exclu\u00eddo')
    security.audit(db, user, "sprint_excluido", f"{project.name}: {sprint.name}", workspace_id=workspace.id)
    db.delete(sprint)
    db.commit()
