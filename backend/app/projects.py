"""Projetos, colunas e tarefas. Toda rota passa por `member_workspace` e confere que o item e daquela area."""

from datetime import date, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import access, security
from app.db import get_db
from app.models import AuditLog, BoardColumn, Lane, Membership, Project, Task, User, Workspace
from app.notifications import notify
from app.schemas import BoardOut, ColumnOut, HistoryOut, LaneOut, Named, NewTask, ProjectOut, TaskOut, TaskPatch
from app.workspaces import member_workspace

router = APIRouter(prefix="/api/workspaces/{workspace_id}")
DEFAULT_COLUMNS = ("A fazer", "Em andamento", "Em revisão", "Concluído")


def _project(db: Session, workspace: Workspace, project_id: int) -> Project:
    project = db.get(Project, project_id)
    if not project or project.workspace_id != workspace.id:
        raise HTTPException(404, "Projeto não encontrado")
    return project


def _task(db: Session, workspace: Workspace, task_id: int) -> Task:
    task = db.get(Task, task_id)
    if not task or db.get(Project, task.project_id).workspace_id != workspace.id:
        raise HTTPException(404, "Tarefa não encontrada")
    return task


def _column(db: Session, project_id: int, column_id: int | None) -> BoardColumn:
    column = db.get(BoardColumn, column_id) if column_id else None
    if not column or column.project_id != project_id:
        raise HTTPException(404, "Coluna não encontrada")
    return column


def _lane(db: Session, project_id: int, lane_id: int) -> Lane:
    lane = db.get(Lane, lane_id)
    if not lane or lane.project_id != project_id:
        raise HTTPException(404, "Raia não encontrada")
    return lane


@router.get("/projects", response_model=list[ProjectOut])
def list_projects(workspace: Workspace = Depends(member_workspace), db: Session = Depends(get_db)):
    return db.scalars(select(Project).where(Project.workspace_id == workspace.id).order_by(Project.name)).all()


@router.post("/projects", response_model=ProjectOut, status_code=201)
def new_project(data: Named, workspace: Workspace = Depends(member_workspace),
                user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    project = Project(workspace_id=workspace.id, name=data.name)
    db.add(project)
    db.flush()
    db.add_all(BoardColumn(project_id=project.id, name=name, position=i) for i, name in enumerate(DEFAULT_COLUMNS))
    security.audit(db, user, "projeto_criado", project.name, workspace_id=workspace.id)
    db.commit()
    return project


@router.get("/projects/{project_id}/board", response_model=BoardOut)
def board(project_id: int, workspace: Workspace = Depends(member_workspace), db: Session = Depends(get_db)):
    project = _project(db, workspace, project_id)
    columns = db.scalars(select(BoardColumn).where(BoardColumn.project_id == project.id)
                         .order_by(BoardColumn.position)).all()
    tasks = db.scalars(select(Task).where(Task.project_id == project.id).order_by(Task.id)).all()
    lanes = db.scalars(select(Lane).where(Lane.project_id == project.id).order_by(Lane.position)).all()
    return {"columns": columns, "lanes": lanes, "tasks": tasks}


@router.post("/projects/{project_id}/lanes", response_model=LaneOut, status_code=201)
def new_lane(project_id: int, data: Named, workspace: Workspace = Depends(member_workspace),
             user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    project = _project(db, workspace, project_id)
    existing = db.scalars(select(Lane).where(Lane.project_id == project.id)).all()
    if any(lane.name.lower() == data.name.lower() for lane in existing):
        raise HTTPException(409, "Já existe uma raia com este nome")
    lane = Lane(project_id=project.id, name=data.name, position=len(existing))
    db.add(lane)
    security.audit(db, user, "raia_criada", f"{project.name}: {lane.name}", workspace_id=workspace.id)
    db.commit()
    return lane


@router.post("/projects/{project_id}/columns", response_model=ColumnOut, status_code=201)
def new_column(project_id: int, data: Named, workspace: Workspace = Depends(member_workspace),
               user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    project = _project(db, workspace, project_id)
    existing = db.scalars(select(BoardColumn).where(BoardColumn.project_id == project.id)).all()
    if any(c.name.lower() == data.name.lower() for c in existing):
        raise HTTPException(409, "Já existe uma coluna com este nome")
    column = BoardColumn(project_id=project.id, name=data.name, position=len(existing))
    db.add(column)
    security.audit(db, user, "coluna_criada", f"{project.name}: {column.name}", workspace_id=workspace.id)
    db.commit()
    return column


@router.post("/projects/{project_id}/tasks", response_model=TaskOut, status_code=201)
def new_task(project_id: int, data: NewTask, workspace: Workspace = Depends(member_workspace),
             user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "tarefa.criar", workspace.id)
    project = _project(db, workspace, project_id)
    column = _column(db, project.id, data.column_id)
    lane_id = _lane(db, project.id, data.lane_id).id if data.lane_id is not None else None
    task = Task(project_id=project.id, column_id=column.id, lane_id=lane_id, title=data.title)
    db.add(task)
    db.flush()
    security.audit(db, user, "tarefa_criada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                   detail=f'criou a tarefa em "{column.name}"')
    db.commit()
    return task


def _describe(db: Session, workspace: Workspace, task: Task, field: str, value) -> str:
    """Frase do historico. Tambem recusa coluna ou responsavel que nao sao deste lugar."""
    if field == "column_id":
        old = db.get(BoardColumn, task.column_id).name
        return f'moveu de "{old}" para "{_column(db, task.project_id, value).name}"'
    if field == "lane_id":
        old = db.get(Lane, task.lane_id).name if task.lane_id else "Sem raia"
        new = _lane(db, task.project_id, value).name if value is not None else "Sem raia"
        return f'mudou da raia "{old}" para "{new}"'
    if field == "assignee_id":
        if value is None:
            return "tirou o responsável"
        if not db.get(Membership, (workspace.id, value)):
            raise HTTPException(400, "O responsável precisa participar da área")
        return f"definiu {db.get(User, value).name} como responsável"
    if field == "title":
        return f'mudou o título de "{task.title}" para "{value}"'
    if field == "description":
        # O texto antigo fica no registro, para nada se perder
        return f'mudou a descrição. Antes: "{task.description}"'
    if field == "due":
        return f"mudou o prazo para {value.strftime('%d/%m/%Y')}" if value else "tirou o prazo"
    return f"mudou a prioridade de {task.priority} para {value}"


@router.patch("/tasks/{task_id}", response_model=TaskOut)
def change_task(task_id: int, data: TaskPatch, workspace: Workspace = Depends(member_workspace),
                user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "tarefa.editar", workspace.id)
    task = _task(db, workspace, task_id)
    for field in data.model_fields_set:
        value = getattr(data, field)
        if value is None and field not in ("assignee_id", "due", "lane_id"):
            continue
        if value == getattr(task, field):
            continue
        detail = _describe(db, workspace, task, field, value)
        plain = lambda v: v.isoformat() if isinstance(v, date) else v
        undo = {"type": "task", "task_id": task.id, "field": field, "before": plain(getattr(task, field)), "after": plain(value)}
        setattr(task, field, value)
        if field == "assignee_id" and value is not None:
            notify(db, db.get(User, value), user, task, f'colocou você como responsável por TH-{task.id} "{task.title}"')
        security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                       detail=detail, undo=undo)
    db.commit()
    return task


@router.get("/tasks/{task_id}/history", response_model=list[HistoryOut])
def history(task_id: int, workspace: Workspace = Depends(member_workspace), db: Session = Depends(get_db)):
    task = _task(db, workspace, task_id)
    rows = db.execute(select(AuditLog, User.name).outerjoin(User, User.id == AuditLog.actor_id)
                      .where(AuditLog.task_id == task.id).order_by(AuditLog.id))
    return [{"who": name or log.actor_email, "what": log.detail or log.action,
             "at": log.at.replace(tzinfo=timezone.utc)} for log, name in rows]
