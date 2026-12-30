"""Projetos, colunas e tarefas. Toda rota passa por `member_workspace` e confere que o item e daquela area."""

from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import access, recurrence, rules, security, timing
from app.db import get_db
from app.membership import base_of, level_of, open_folders, open_projects, sees_project, takes_part
from app.models import Attachment, AuditLog, BoardColumn, ChecklistItem, Comment, Folder, Label, Lane, Project, Sprint, Task, TaskLink, TaskLabel, User, Workspace, now
from app.notifications import notify
from app.appearance import zone_of
from app.schemas import BoardOut, ColumnMove, ColumnOut, HistoryOut, LaneOut, Named, NewProject, NewTask, ProjectListOut, ProjectOut, ProjectPatch, TaskOut, TaskPatch
from app.workspaces import member_workspace

router = APIRouter(prefix="/api/workspaces/{workspace_id}")
DEFAULT_COLUMNS = ("A fazer", "Em andamento", "Em revisão", "Concluído")


def manages(db: Session, user: User, project: Project) -> bool:
    """Quem pode mudar o acesso do quadro: quem configura a area ou o gestor dele."""
    if access.can(db, user, "area.configurar", project.workspace_id):
        return True
    return level_of(db, project, user.id) == 4


def situations(db: Session, project_ids: list[int]) -> dict[int, str]:
    """Calculada pelos cartoes: planejado se nada comecou, manutencao se tudo terminou, andamento no resto."""
    ends: dict[int, list[int]] = {}
    query = select(BoardColumn.project_id, BoardColumn.id).where(BoardColumn.project_id.in_(project_ids),
                                                                 BoardColumn.removed.is_not(True))
    for project_id, column_id in db.execute(query.order_by(BoardColumn.position)):
        ends.setdefault(project_id, []).append(column_id)
    cards: dict[int, list[tuple[bool, bool]]] = {}
    for project_id, column_id, done in db.execute(select(Task.project_id, Task.column_id, Task.done)
                                                  .where(Task.project_id.in_(project_ids), Task.archived.is_not(True))):
        columns = ends.get(project_id) or [column_id]
        finished = bool(done) or column_id == columns[-1]
        cards.setdefault(project_id, []).append((finished, finished or column_id != columns[0]))
    return {project_id: "manutencao" if all(f for f, _ in found) else "andamento" if any(s for _, s in found) else "planejado"
            for project_id, found in cards.items()}


def folder_for(db: Session, user: User, workspace: Workspace, folder_id: int | None) -> Folder | None:
    """A pasta onde a pessoa vai por um quadro: precisa ser desta area e estar aberta para ela."""
    if folder_id is None:
        return None
    folder = db.get(Folder, folder_id)
    if not folder or folder.deleted or folder.workspace_id != workspace.id \
            or db.scalar(open_folders(user.id).where(Folder.id == folder_id)) is None:
        raise HTTPException(404, "Pasta não encontrada")
    return folder


def _project(db: Session, workspace: Workspace, project_id: int) -> Project:
    project = db.get(Project, project_id)
    if not project or project.workspace_id != workspace.id or project.archived:
        raise HTTPException(404, "Projeto não encontrado")
    return project


def _task(db: Session, workspace: Workspace, task_id: int) -> Task:
    task = db.get(Task, task_id)
    project = db.get(Project, task.project_id) if task else None
    if not project or project.workspace_id != workspace.id or project.archived:
        raise HTTPException(404, "Tarefa não encontrada")
    return task


def _column(db: Session, project_id: int, column_id: int | None) -> BoardColumn:
    column = db.get(BoardColumn, column_id) if column_id else None
    if not column or column.project_id != project_id or column.removed:
        raise HTTPException(404, "Coluna não encontrada")
    return column


def _lane(db: Session, project_id: int, lane_id: int) -> Lane:
    lane = db.get(Lane, lane_id)
    if not lane or lane.project_id != project_id or lane.removed:
        raise HTTPException(404, "Raia não encontrada")
    return lane


def _live(db: Session, model, project_id: int) -> list:
    """Colunas ou raias que ainda estao no quadro."""
    query = select(model).where(model.project_id == project_id, model.removed.is_not(True))
    return list(db.scalars(query.order_by(model.position)))


def _cell(db: Session, project_id: int, column_id: int, lane_id: int | None) -> list[Task]:
    """As tarefas de uma coluna (e raia), na ordem do quadro."""
    query = select(Task).where(Task.project_id == project_id, Task.column_id == column_id, Task.lane_id == lane_id)
    return list(db.scalars(query.order_by(Task.position, Task.id)))


def _next_position(db: Session, project_id: int) -> int:
    return (db.scalar(select(func.max(Task.position)).where(Task.project_id == project_id)) or 0) + 1


def _place(db: Session, task: Task, before_id: int | None) -> bool:
    """Poe a tarefa antes de `before_id`, ou no fim. Diz se a ordem mudou."""
    if before_id == task.id:
        return False
    cell = _cell(db, task.project_id, task.column_id, task.lane_id)
    others = [t for t in cell if t.id != task.id]
    index = next((i for i, t in enumerate(others) if t.id == before_id), None)
    if before_id is not None and index is None:
        raise HTTPException(409, "O projeto mudou. Recarregue e tente de novo.")
    ordered = others + [task] if index is None else others[:index] + [task] + others[index:]
    if [t.id for t in ordered] == [t.id for t in cell]:
        return False
    for position, item in enumerate(ordered, 1):
        item.position = position
    return True


def _others_task(db: Session, user: User, task: Task, data: TaskPatch) -> None:
    """Tirar outra pessoa e so de quem criou a tarefa e do gestor. Iniciar a tarefa dos outros, so entrando nela."""
    wanted = task.assignee_ids if data.assignee_ids is None else data.assignee_ids
    removes = set(task.assignee_ids) - set(wanted) - {user.id}
    starts = bool(task.assignee_ids) and user.id not in wanted and data.column_id not in (None, task.column_id) \
        and data.column_id in timing.timed_columns(db, task.project_id)
    if not (removes or starts) or manages(db, user, db.get(Project, task.project_id)):
        return
    if starts:
        names = ", ".join(db.get(User, i).name for i in task.assignee_ids)
        raise HTTPException(409, f"A tarefa é de {names}")
    creator = db.scalar(select(AuditLog.actor_id).where(AuditLog.action == "tarefa_criada", AuditLog.task_id == task.id)
                        .order_by(AuditLog.id).limit(1))
    if creator != user.id:
        raise HTTPException(403, "Só quem criou a tarefa ou o gestor tira outra pessoa")


@router.get("/projects", response_model=list[ProjectListOut])
def list_projects(archived: bool = False, workspace: Workspace = Depends(member_workspace),
                  user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    counts = dict(db.execute(select(Task.project_id, func.count()).join(Project, Project.id == Task.project_id)
                             .where(Project.workspace_id == workspace.id, Task.archived.is_not(True))
                             .group_by(Task.project_id)).all())
    today = datetime.now(zone_of(db)[1]).date()
    pending = {row.project_id: row for row in db.execute(
        select(Task.project_id, func.count().label("open"), func.count().filter(Task.due < today).label("overdue"),
               func.min(Task.due).filter(Task.due >= today).label("next_due"))
        .join(Project, Project.id == Task.project_id)
        .where(Project.workspace_id == workspace.id, Task.archived.is_not(True), Task.done.is_not(True))
        .group_by(Task.project_id))}
    hidden = Project.archived.is_(True) if archived else Project.archived.is_not(True)
    projects = db.scalars(select(Project).where(Project.workspace_id == workspace.id, hidden, Project.id.in_(open_projects(user.id)))
                          .order_by(Project.name))
    projects = list(projects)
    state = situations(db, [p.id for p in projects])
    of = dict(db.execute(select(Task.id, Task.project_id).where(Task.project_id.in_([p.id for p in projects]))).all())
    spent = {}
    for task_id, seconds in timing.totals(db, list(of))[0].items():
        spent[of[task_id]] = spent.get(of[task_id], 0) + seconds
    return [ProjectListOut(id=p.id, name=p.name, description=p.description, tasks=counts.get(p.id, 0), created_at=p.created_at,
                           **({"open": pending[p.id].open, "overdue": pending[p.id].overdue, "next_due": pending[p.id].next_due} if p.id in pending else {}),
                           restricted=base_of(db, p) == 0, manage=manages(db, user, p), folder_id=p.folder_id,
                           seconds=spent.get(p.id, 0), situation=state.get(p.id, "planejado"),
                           edit="tarefa.editar" in access.keys_for(db, user, workspace.id, p.id),
                           keys=sorted(access.keys_for(db, user, workspace.id, p.id) & access.BOARD_KEYS))
            for p in projects]


@router.post("/projects", response_model=ProjectOut, status_code=201)
def new_project(data: NewProject, workspace: Workspace = Depends(member_workspace),
                user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "quadro.criar", workspace.id)
    folder_for(db, user, workspace, data.folder_id)
    project = Project(workspace_id=workspace.id, name=data.name, folder_id=data.folder_id, owner_id=user.id)
    db.add(project)
    db.flush()
    db.add_all(BoardColumn(project_id=project.id, name=name, position=i) for i, name in enumerate(DEFAULT_COLUMNS))
    security.audit(db, user, "projeto_criado", project.name, workspace_id=workspace.id, project_id=project.id)
    db.commit()
    return project


@router.patch("/projects/{project_id}", response_model=ProjectOut)
def change_project(project_id: int, data: ProjectPatch, workspace: Workspace = Depends(member_workspace),
                   user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    # Nao usa _project: o arquivado precisa ser alcancado para voltar
    project = db.get(Project, project_id)
    if not project or project.workspace_id != workspace.id:
        raise HTTPException(404, "Projeto não encontrado")
    if data.name and data.name != project.name:
        others = db.scalars(select(Project.name).where(Project.workspace_id == workspace.id, Project.id != project.id,
                                                     Project.deleted.is_not(True)))
        if data.name.lower() in (n.lower() for n in others):
            raise HTTPException(409, "Já existe um projeto com este nome")
        security.audit(db, user, "projeto_renomeado", f'"{project.name}" para "{data.name}"', workspace_id=workspace.id)
        project.name = data.name
    if data.description is not None and data.description != (project.description or ""):
        security.audit(db, user, "projeto_descrito", project.name, workspace_id=workspace.id,
                       detail="mudou a descrição do projeto" if data.description else "apagou a descrição do projeto")
        project.description = data.description or None
    if data.archived is not None and data.archived != bool(project.archived):
        action = "projeto_arquivado" if data.archived else "projeto_restaurado"
        security.audit(db, user, action, project.name, workspace_id=workspace.id)
        project.archived = data.archived
    db.commit()
    return project


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project_id: int, workspace: Workspace = Depends(member_workspace),
                   user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    project = db.get(Project, project_id)
    if not project or project.workspace_id != workspace.id:
        raise HTTPException(404, "Projeto não encontrado")
    if not manages(db, user, project):
        raise HTTPException(403, "Só o gestor do projeto ou quem configura a área apaga o projeto")
    security.audit(db, user, "projeto_excluido", project.name, workspace_id=workspace.id, project_id=project.id)
    project.deleted = project.archived = True
    db.commit()


@router.get("/projects/{project_id}/board", response_model=BoardOut)
def board(project_id: int, workspace: Workspace = Depends(member_workspace), db: Session = Depends(get_db)):
    project = _project(db, workspace, project_id)
    columns = _live(db, BoardColumn, project.id)
    tasks = db.scalars(select(Task).where(Task.project_id == project.id).order_by(Task.position, Task.id)).all()
    lanes = _live(db, Lane, project.id)
    # Quantos comentarios e anexos cada cartao tem
    counts = {model: dict(db.execute(select(model.task_id, func.count()).join(Task, Task.id == model.task_id)
                                     .where(Task.project_id == project.id).group_by(model.task_id)).all())
              for model in (Comment, Attachment)}
    labels = db.scalars(select(Label).where(Label.project_id == project.id, Label.removed.is_(False))
                        .order_by(Label.id)).all()
    tagged: dict[int, list[int]] = {}
    for row in db.scalars(select(TaskLabel).join(Label, Label.id == TaskLabel.label_id)
                          .where(Label.project_id == project.id, Label.removed.is_(False)).order_by(TaskLabel.label_id)):
        tagged.setdefault(row.task_id, []).append(row.label_id)
    checks = {task_id: (done or 0, total) for task_id, done, total in db.execute(
        select(ChecklistItem.task_id, func.sum(ChecklistItem.done), func.count()).join(Task, Task.id == ChecklistItem.task_id)
        .where(Task.project_id == project.id, ChecklistItem.removed.is_(False)).group_by(ChecklistItem.task_id))}
    waits: dict[int, list[int]] = {}
    for link in db.scalars(select(TaskLink).join(Task, Task.id == TaskLink.task_id)
                           .where(Task.project_id == project.id).order_by(TaskLink.other_id)):
        waits.setdefault(link.task_id, []).append(link.other_id)
    spent, running = timing.totals(db, [t.id for t in tasks])
    counted = timing.timed_columns(db, project.id)
    columns = [ColumnOut(id=c.id, name=c.name, timed=c.id in counted) for c in columns]
    cards = [TaskOut.model_validate(t).model_copy(update={
        "seconds": spent.get(t.id, 0), "running": t.id in running,
        "comments": counts[Comment].get(t.id, 0), "files": counts[Attachment].get(t.id, 0), "label_ids": tagged.get(t.id, []), "depends": waits.get(t.id, []),
        "check_done": checks.get(t.id, (0, 0))[0], "check_total": checks.get(t.id, (0, 0))[1]}) for t in tasks]
    return {"columns": columns, "lanes": lanes, "labels": labels, "tasks": cards}


@router.post("/projects/{project_id}/lanes", response_model=LaneOut, status_code=201)
def new_lane(project_id: int, data: Named, workspace: Workspace = Depends(member_workspace),
             user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    project = _project(db, workspace, project_id)
    existing = _live(db, Lane, project.id)
    if any(lane.name.lower() == data.name.lower() for lane in existing):
        raise HTTPException(409, "Já existe uma raia com este nome")
    position = max((lane.position for lane in existing), default=-1) + 1
    lane = Lane(project_id=project.id, name=data.name, position=position)
    db.add(lane)
    security.audit(db, user, "raia_criada", f"{project.name}: {lane.name}", workspace_id=workspace.id)
    db.commit()
    return lane


@router.post("/projects/{project_id}/columns", response_model=ColumnOut, status_code=201)
def new_column(project_id: int, data: Named, workspace: Workspace = Depends(member_workspace),
               user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    project = _project(db, workspace, project_id)
    existing = _live(db, BoardColumn, project.id)
    if any(c.name.lower() == data.name.lower() for c in existing):
        raise HTTPException(409, "Já existe uma coluna com este nome")
    position = max((c.position for c in existing), default=-1) + 1
    column = BoardColumn(project_id=project.id, name=data.name, position=position)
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
    task = Task(project_id=project.id, column_id=column.id, lane_id=lane_id, title=data.title,
                position=_next_position(db, project.id))
    db.add(task)
    db.flush()
    if recurrence.finished(db, task):
        task.done_at = now()
    security.audit(db, user, "tarefa_criada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                   detail=f'criou a tarefa em "{column.name}"')
    rules.apply(db, user, workspace.id, task)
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
    if field == "assignee_ids":
        added = [i for i in value if i not in task.assignee_ids]
        for person in added:
            if not takes_part(db, workspace.id, person):
                raise HTTPException(400, "O responsável precisa participar da área")
            if not sees_project(db, task.project_id, person):
                raise HTTPException(400, "O responsável precisa participar deste projeto")
        names = lambda ids: ", ".join(db.get(User, i).name for i in ids)
        removed = [i for i in task.assignee_ids if i not in value]
        parts = [f"incluiu {names(added)} como responsável"] if added else []
        if removed:
            parts.append(f"tirou {names(removed)} dos responsáveis")
        return " e ".join(parts)
    if field == "title":
        return f'mudou o título de "{task.title}" para "{value}"'
    if field == "description":
        # O texto antigo fica no registro, para nada se perder
        return f'mudou a descrição. Antes: "{task.description}"' if task.description else "adicionou a descrição"
    if field == "due":
        return f"mudou o prazo para {value.strftime('%d/%m/%Y')}" if value else "tirou o prazo"
    if field == "start":
        return f"mudou o início para {value.strftime('%d/%m/%Y')}" if value else "tirou a data de início"
    if field == "kind":
        return f"mudou o tipo de {task.kind} para {value}"
    if field == "cover":
        return "mudou a capa" if value else "tirou a capa"
    if field == "requester":
        return f"definiu {value} como solicitante" if value else "tirou o solicitante"
    if field == "recurrence":
        return f"passou a repetir {recurrence.NAMES[value]}" if value else "parou de repetir"
    if field == "points":
        return f"definiu {value} pontos" if value else "tirou os pontos"
    if field == "sprint_id":
        if value is None:
            return f'tirou do sprint "{db.get(Sprint, task.sprint_id).name}"'
        sprint = db.get(Sprint, value)
        if not sprint or sprint.project_id != task.project_id:
            raise HTTPException(404, "Sprint n\u00e3o encontrado")
        if sprint.closed_at:
            raise HTTPException(409, "Este sprint j\u00e1 foi encerrado")
        return f'colocou no sprint "{sprint.name}"'
    if field == "done":
        return "marcou como concluída" if value else "reabriu a tarefa"
    if field == "archived":
        return "arquivou a tarefa" if value else "restaurou a tarefa"
    return f"mudou a prioridade de {task.priority} para {value}"


@router.patch("/tasks/{task_id}", response_model=TaskOut)
def change_task(task_id: int, data: TaskPatch, workspace: Workspace = Depends(member_workspace),
                user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "tarefa.editar", workspace.id)
    task = _task(db, workspace, task_id)
    _others_task(db, user, task, data)
    place = (task.column_id, task.lane_id)
    was_finished = recurrence.finished(db, task)
    for field in data.model_fields_set - {"before_id"}:
        value = getattr(data, field)
        if field == "assignee_ids" and value is not None:
            value = list(dict.fromkeys(value))
            if set(value) == set(task.assignee_ids):
                continue
        if value is None and field not in ("due", "lane_id", "cover", "requester", "start", "recurrence", "points", "sprint_id"):
            continue
        if value == getattr(task, field):
            continue
        detail = _describe(db, workspace, task, field, value)
        plain = lambda v: v.isoformat() if isinstance(v, date) else v
        undo = {"type": "task", "task_id": task.id, "field": field, "before": plain(getattr(task, field)), "after": plain(value)}
        added = [i for i in value if i not in task.assignee_ids] if field == "assignee_ids" else []
        setattr(task, field, value)
        for person in added:
            notify(db, db.get(User, person), user, task, f'colocou você como responsável por TH-{task.id} "{task.title}"', "assigned")
        security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                       detail=detail, undo=undo)
    # Mudar de coluna ou concluir desfaz as pausas
    if place[0] != task.column_id or was_finished != recurrence.finished(db, task):
        for person in task.people:
            person.paused = False
    # A coluna pode ter sido excluida enquanto a tarefa estava arquivada
    if not task.archived and db.get(BoardColumn, task.column_id).removed:
        first = _live(db, BoardColumn, task.project_id)[0]
        task.column_id = first.id
        security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                       detail=f'voltou para "{first.name}", porque a coluna dela foi excluída')
    moved = place != (task.column_id, task.lane_id)
    if moved or "before_id" in data.model_fields_set:
        db.flush()
        # Quem muda de coluna sem dizer onde vai para o fim
        if _place(db, task, data.before_id) and not moved:
            security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                           detail=f'mudou a ordem na coluna "{db.get(BoardColumn, task.column_id).name}"')
    db.flush()
    if not was_finished and recurrence.finished(db, task):
        task.done_at = now()
        if task.recurrence and not task.archived:
            first = _live(db, BoardColumn, task.project_id)[0]
            recurrence.create_next(db, user, workspace.id, task, first.id, _next_position(db, task.project_id))
    # Depois da repeticao, para a proxima nascer sem o que a regra muda ao concluir
    if place[0] != task.column_id:
        rules.apply(db, user, workspace.id, task, skip=data.model_fields_set)
    db.commit()
    return task


@router.get("/tasks/{task_id}/history", response_model=list[HistoryOut])
def history(task_id: int, workspace: Workspace = Depends(member_workspace), db: Session = Depends(get_db)):
    task = _task(db, workspace, task_id)
    rows = db.execute(select(AuditLog, User.name).outerjoin(User, User.id == AuditLog.actor_id)
                      .where(AuditLog.task_id == task.id).order_by(AuditLog.id))
    return [{"who": name or log.actor_email, "what": log.detail or log.action,
             "at": log.at.replace(tzinfo=timezone.utc)} for log, name in rows]


def _rename(db: Session, user: User, workspace: Workspace, item, name: str, kind: str, action: str) -> None:
    if name == item.name:
        return
    if any(o.id != item.id and o.name.lower() == name.lower() for o in _live(db, type(item), item.project_id)):
        raise HTTPException(409, f"Já existe uma {kind} com este nome")
    security.audit(db, user, action, f'{db.get(Project, item.project_id).name}: "{item.name}" para "{name}"',
                   workspace_id=workspace.id)
    item.name = name
    db.commit()


@router.patch("/projects/{project_id}/columns/{column_id}", response_model=ColumnOut)
def rename_column(project_id: int, column_id: int, data: Named, workspace: Workspace = Depends(member_workspace),
                  user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    column = _column(db, _project(db, workspace, project_id).id, column_id)
    timing.pin_columns(db, column.project_id)
    _rename(db, user, workspace, column, data.name, "coluna", "coluna_renomeada")
    return column


@router.patch("/projects/{project_id}/lanes/{lane_id}", response_model=LaneOut)
def rename_lane(project_id: int, lane_id: int, data: Named, workspace: Workspace = Depends(member_workspace),
                user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    lane = _lane(db, _project(db, workspace, project_id).id, lane_id)
    _rename(db, user, workspace, lane, data.name, "raia", "raia_renomeada")
    return lane


@router.post("/projects/{project_id}/columns/{column_id}/move", status_code=204)
def move_column(project_id: int, column_id: int, data: ColumnMove, workspace: Workspace = Depends(member_workspace),
                user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    project = _project(db, workspace, project_id)
    column = _column(db, project.id, column_id)
    columns = _live(db, BoardColumn, project.id)
    ordered = [c for c in columns if c.id != column.id]
    ordered.insert(data.index, column)
    if ordered == columns:
        return
    for position, item in enumerate(ordered):
        item.position = position
    security.audit(db, user, "coluna_movida", f"{project.name}: {column.name}", workspace_id=workspace.id,
                   detail=f"agora é a {ordered.index(column) + 1}ª coluna")
    db.commit()


@router.delete("/projects/{project_id}/columns/{column_id}", status_code=204)
def delete_column(project_id: int, column_id: int, workspace: Workspace = Depends(member_workspace),
                  user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    project = _project(db, workspace, project_id)
    column = _column(db, project.id, column_id)
    if db.scalar(select(Task.id).where(Task.column_id == column.id, Task.archived.is_(False)).limit(1)):
        raise HTTPException(409, "Mova as tarefas desta coluna antes de excluir")
    if len(_live(db, BoardColumn, project.id)) == 1:
        raise HTTPException(409, "O projeto precisa de pelo menos uma coluna")
    column.removed = True
    security.audit(db, user, "coluna_excluida", f"{project.name}: {column.name}", workspace_id=workspace.id)
    db.commit()


@router.delete("/projects/{project_id}/lanes/{lane_id}", status_code=204)
def delete_lane(project_id: int, lane_id: int, workspace: Workspace = Depends(member_workspace),
                user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    project = _project(db, workspace, project_id)
    lane = _lane(db, project.id, lane_id)
    # Cada tarefa que sai da raia fica registrada no proprio historico
    for task in db.scalars(select(Task).where(Task.lane_id == lane.id)):
        task.lane_id = None
        security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                       detail=f'saiu da raia "{lane.name}", que foi excluída')
    lane.removed = True
    security.audit(db, user, "raia_excluida", f"{project.name}: {lane.name}", workspace_id=workspace.id)
    db.commit()
