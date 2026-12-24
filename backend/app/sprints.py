"""Sprints de um projeto: um ciclo com datas e objetivo. Um deles e o ativo.

Encerrar guarda os numeros do momento e leva o que sobrou para outro sprint ou de volta para a fila."""

import json
from datetime import date, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import access, recurrence, security
from app.appearance import zone_of
from app.db import get_db
from app.models import Sprint, Task, User, Workspace, now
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
    result = json.loads(sprint.result) if sprint.result else None
    return {"id": sprint.id, "name": sprint.name, "goal": sprint.goal, "start": sprint.start,
            "end": sprint.end, "active": sprint.active,
            "closed_at": sprint.closed_at.replace(tzinfo=timezone.utc) if sprint.closed_at else None,
            "result": {k: v for k, v in result.items() if k != "tasks"} if result else None}


def _all(db: Session, project_id: int) -> list[Sprint]:
    return list(db.scalars(select(Sprint).where(Sprint.project_id == project_id).order_by(Sprint.start, Sprint.id)))


def _check(data: SprintIn, others: list[Sprint]) -> None:
    if not data.name:
        raise HTTPException(422, "D\u00ea um nome ao sprint")
    if data.end < data.start:
        raise HTTPException(422, "O fim precisa ser depois do in\u00edcio")
    if (data.end - data.start).days > 365:
        raise HTTPException(422, "Um sprint vai at\u00e9 um ano")
    if any(s.name.lower() == data.name.lower() for s in others):
        raise HTTPException(409, "J\u00e1 existe um sprint com este nome")


def _open(sprint: Sprint) -> Sprint:
    """Encerrado e registro: nao muda mais."""
    if sprint.closed_at:
        raise HTTPException(409, "Este sprint j\u00e1 foi encerrado")
    return sprint


def snapshot(db: Session, sprint: Sprint, zone) -> tuple[list[dict], list[Task]]:
    """O que o sprint tem agora: os itens contados e as tarefas que ainda nao terminaram."""
    items, leftover = [], []
    for task in db.scalars(select(Task).where(Task.sprint_id == sprint.id).order_by(Task.id)):
        done = recurrence.finished(db, task)
        # Arquivada sem terminar foi abandonada: nao conta e nao anda
        if task.archived and not done:
            continue
        done_day = task.done_at.replace(tzinfo=timezone.utc).astimezone(zone).date() if done and task.done_at else None
        items.append({"task_id": task.id, "points": task.points or 0, "done": done,
                      "done_day": done_day.isoformat() if done_day else None})
        if not done:
            leftover.append(task)
    return items, leftover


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
    sprint = _open(_find(db, project.id, sprint_id))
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
    sprint = _open(_find(db, project.id, sprint_id))
    # Cada tarefa que sai fica registrada no proprio historico; a tarefa em si continua
    for task in db.scalars(select(Task).where(Task.sprint_id == sprint.id)):
        task.sprint_id = None
        security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                       detail=f'saiu do sprint "{sprint.name}", que foi exclu\u00eddo')
    security.audit(db, user, "sprint_excluido", f"{project.name}: {sprint.name}", workspace_id=workspace.id)
    db.delete(sprint)
    db.commit()


class Closing(BaseModel):
    # Para onde vai o que nao foi concluido; vazio volta para a fila
    move_to: int | None = None


@router.post("/{sprint_id}/close")
def close_sprint(project_id: int, sprint_id: int, data: Closing, workspace: Workspace = Depends(member_workspace),
                 user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    project = _project(db, workspace, project_id)
    sprint = _open(_find(db, project.id, sprint_id))
    target = _open(_find(db, project.id, data.move_to)) if data.move_to is not None else None
    if target and target.id == sprint.id:
        raise HTTPException(422, "Escolha outro sprint para o que sobrou")

    items, leftover = snapshot(db, sprint, zone_of(db)[1])

    for task in leftover:
        task.sprint_id = target.id if target else None
        where = f'foi para o sprint "{target.name}"' if target else "voltou para a fila"
        security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                       detail=f'n\u00e3o terminou no sprint "{sprint.name}" e {where}')

    finished = [i for i in items if i["done"]]
    sprint.result = json.dumps({"planned_tasks": len(items), "done_tasks": len(finished),
                                "planned_points": sum(i["points"] for i in items),
                                "done_points": sum(i["points"] for i in finished), "tasks": items})
    sprint.closed_at = now()
    sprint.active = False
    if target:
        for other in _all(db, project.id):
            other.active = other.id == target.id
    security.audit(db, user, "sprint_encerrado",
                   f"{project.name}: {sprint.name}, {len(finished)} de {len(items)} tarefas conclu\u00eddas",
                   workspace_id=workspace.id)
    db.commit()
    return _out(sprint)
