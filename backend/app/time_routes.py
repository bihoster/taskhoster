"""Tempo das tarefas, coluna que conta e expediente."""

from datetime import time
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import access, security, timing
from app.db import get_db
from app.lifecycle import _people, _set
from app.models import BoardColumn, ProjectResponsible, TimeEntry, User, WorkTime, Workspace, now
from app.projects import _column, _project, _task, manages
from app.workspaces import member_workspace

router = APIRouter(prefix="/api/workspaces/{workspace_id}")
settings_router = APIRouter(prefix="/api/work-time")


class Settings(BaseModel):
    days: list[int] = Field(min_length=1, max_length=7)
    start: str
    end: str
    lunch_start: str
    lunch_end: str
    overlap: Literal["split", "single", "full"]

    @field_validator("days")
    @classmethod
    def week(cls, value):
        if set(value) - set(range(7)):
            raise ValueError("Dia inválido")
        return sorted(set(value))

    @field_validator("start", "end", "lunch_start", "lunch_end")
    @classmethod
    def clock(cls, value):
        return time.fromisoformat(value).strftime("%H:%M")


class Correction(BaseModel):
    user_id: int
    # Negativo tira tempo
    minutes: int = Field(ge=-100_000, le=100_000)
    reason: str = Field(min_length=3, max_length=200)


class Timed(BaseModel):
    timed: bool


@settings_router.get("")
def read_settings(user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    row = timing.settings(db)
    return {"days": [int(d) for d in row.days.split(",") if d], "start": row.start, "end": row.end,
            "lunch_start": row.lunch_start, "lunch_end": row.lunch_end, "overlap": row.overlap}


@settings_router.put("", status_code=204)
def save_settings(data: Settings, user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "sistema.administrar")
    if data.end <= data.start or data.lunch_end < data.lunch_start:
        raise HTTPException(400, "O fim precisa ser depois do início")
    row = db.get(WorkTime, 1) or WorkTime(id=1)
    values = data.model_dump() | {"days": ",".join(map(str, data.days))}
    def apply():
        for key, value in values.items():
            setattr(row, key, value)
        db.add(row)
        db.flush()

    timing.restart(db, apply)
    security.audit(db, user, "configuracao_alterada", "Tempo de trabalho", detail="mudou o expediente ou a contagem do tempo")
    db.commit()


@router.post("/tasks/{task_id}/assume", status_code=204)
def assume_task(task_id: int, workspace: Workspace = Depends(member_workspace),
                user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    """A pessoa pega a tarefa. Num projeto livre, passa a responder por ele."""
    access.require(db, user, "tarefa.editar", workspace.id)
    task = _task(db, workspace, task_id)
    project = _project(db, workspace, task.project_id)
    if task.assignee_id not in (None, user.id):
        raise HTTPException(409, f"A tarefa é de {db.get(User, task.assignee_id).name}")
    if project.situation in timing.STOPPED:
        raise HTTPException(409, "O projeto está parado. Retome antes de iniciar uma tarefa.")
    if task.assignee_id is None:
        task.assignee_id = user.id
        security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                       detail="assumiu a tarefa")
    if not _people(db, project):
        db.merge(ProjectResponsible(project_id=project.id, user_id=user.id))
        security.audit(db, user, "quadro_assumido", project.name, workspace_id=workspace.id, project_id=project.id,
                       detail="assumiu o projeto ao iniciar uma tarefa")
    if (project.situation or "planejado") == "planejado":
        _set(db, user, project, "andamento")
    db.commit()


@router.get("/tasks/{task_id}/time")
def task_time(task_id: int, workspace: Workspace = Depends(member_workspace), db: Session = Depends(get_db)):
    task = _task(db, workspace, task_id)
    moment, people, running = now(), {}, False
    entries = db.execute(select(TimeEntry, User.name).join(User, User.id == TimeEntry.user_id)
                         .where(TimeEntry.task_id == task.id).order_by(TimeEntry.id))
    corrections = []
    for entry, name in entries:
        seconds = timing.seconds_of(db, entry, moment)
        person = people.setdefault(entry.user_id, {"user_id": entry.user_id, "name": name, "seconds": 0})
        person["seconds"] += seconds
        running = running or (entry.ended_at is None and not entry.manual)
        if entry.manual:
            corrections.append({"name": name, "seconds": seconds, "reason": entry.reason})
    return {"seconds": sum(p["seconds"] for p in people.values()), "running": running,
            "people": list(people.values()), "corrections": corrections}


@router.post("/tasks/{task_id}/time", status_code=204)
def correct_time(task_id: int, data: Correction, workspace: Workspace = Depends(member_workspace),
                 user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    """Cada um corrige o próprio tempo; o gestor do quadro corrige o de qualquer um."""
    access.require(db, user, "tarefa.editar", workspace.id)
    task = _task(db, workspace, task_id)
    project = _project(db, workspace, task.project_id)
    if data.user_id != user.id and not manages(db, user, project):
        raise HTTPException(403, "Só o gestor do projeto corrige o tempo de outra pessoa")
    person = db.get(User, data.user_id)
    if not person:
        raise HTTPException(404, "Pessoa não encontrada")
    moment = now()
    db.add(TimeEntry(task_id=task.id, user_id=person.id, started_at=moment, ended_at=moment, seconds=data.minutes * 60,
                     manual=True, reason=data.reason))
    security.audit(db, user, "tempo_corrigido", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                   detail=f"corrigiu em {data.minutes:+d} min o tempo de {person.name}: {data.reason}")
    db.commit()


@router.put("/projects/{project_id}/columns/{column_id}/timed", status_code=204)
def set_timed(project_id: int, column_id: int, data: Timed, workspace: Workspace = Depends(member_workspace),
              user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    project = _project(db, workspace, project_id)
    column = _column(db, project.id, column_id)
    current = timing.timed_columns(db, project.id)
    for other in db.scalars(select(BoardColumn).where(BoardColumn.project_id == project.id, BoardColumn.removed.is_not(True))):
        other.timed = data.timed if other.id == column.id else other.id in current
    security.audit(db, user, "coluna_contagem", f"{project.name}: {column.name}", workspace_id=workspace.id,
                   project_id=project.id, detail="o tempo passa a contar aqui" if data.timed else "o tempo deixa de contar aqui")
    db.commit()
