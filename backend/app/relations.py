"""Ligacoes entre tarefas: subtarefa e dependencia. As duas pontas sao sempre do mesmo projeto."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import access, security
from app.db import get_db
from app.models import BoardColumn, Task, TaskLink, User, Workspace
from app.projects import _next_position, _task
from app.schemas import NewSubtask, TaskOut
from app.workspaces import member_workspace

router = APIRouter(prefix="/api/workspaces/{workspace_id}/tasks/{task_id}")


@router.post("/subtasks", response_model=TaskOut, status_code=201)
def new_subtask(task_id: int, data: NewSubtask, workspace: Workspace = Depends(member_workspace),
                user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "tarefa.criar", workspace.id)
    parent = _task(db, workspace, task_id)
    # So um nivel, para a arvore nao se perder
    if parent.parent_id:
        raise HTTPException(400, "Uma subtarefa não pode ter outra subtarefa")
    column = db.scalar(select(BoardColumn).where(BoardColumn.project_id == parent.project_id, BoardColumn.removed.is_not(True))
                       .order_by(BoardColumn.position).limit(1))
    task = Task(project_id=parent.project_id, column_id=column.id, lane_id=parent.lane_id, parent_id=parent.id,
                title=data.title, position=_next_position(db, parent.project_id))
    db.add(task)
    db.flush()
    security.audit(db, user, "tarefa_criada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                   detail=f"criou a tarefa como subtarefa de TH-{parent.id}")
    security.audit(db, user, "tarefa_alterada", f"TH-{parent.id}", workspace_id=workspace.id, task_id=parent.id,
                   detail=f'adicionou a subtarefa TH-{task.id} "{task.title}"')
    db.commit()
    return task


def _waits_for(db: Session, start: int, target: int) -> bool:
    """Se `start` ja depende de `target`, direto ou por outras tarefas."""
    seen, queue = set(), [start]
    while queue:
        current = queue.pop()
        if current == target:
            return True
        if current not in seen:
            seen.add(current)
            queue += db.scalars(select(TaskLink.other_id).where(TaskLink.task_id == current))
    return False


def _log_link(db: Session, user: User, workspace: Workspace, task: Task, other: Task, verb: str) -> None:
    security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                   detail=f'{verb} a dependência de TH-{other.id} "{other.title}"')


@router.put("/depends/{other_id}", status_code=204)
def add_dependency(task_id: int, other_id: int, workspace: Workspace = Depends(member_workspace),
                   user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "tarefa.editar", workspace.id)
    task, other = _task(db, workspace, task_id), _task(db, workspace, other_id)
    if other.project_id != task.project_id:
        raise HTTPException(400, "As duas tarefas precisam ser do mesmo projeto")
    if db.get(TaskLink, (task.id, other.id)):
        return
    if _waits_for(db, other.id, task.id):
        raise HTTPException(400, "Isso faria uma tarefa esperar por ela mesma")
    db.add(TaskLink(task_id=task.id, other_id=other.id))
    _log_link(db, user, workspace, task, other, "adicionou")
    db.commit()


@router.delete("/depends/{other_id}", status_code=204)
def remove_dependency(task_id: int, other_id: int, workspace: Workspace = Depends(member_workspace),
                      user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "tarefa.editar", workspace.id)
    task = _task(db, workspace, task_id)
    link = db.get(TaskLink, (task.id, other_id))
    if link:
        db.delete(link)
        _log_link(db, user, workspace, task, db.get(Task, other_id), "tirou")
        db.commit()
