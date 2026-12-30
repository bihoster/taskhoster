"""Converter um quadro em projetos: o quadro vira pasta, cada cartão vira projeto e o que há dentro vira tarefa.

A prévia e a conversão saem do mesmo plano. O quadro antigo é arquivado, nunca apagado."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session

from app import security
from app.db import get_db
from app.models import (Attachment, AuditLog, BoardColumn, ChecklistItem, Comment, Folder, FolderAccess, Label, Project,
                        ProjectAccess, Task, TaskLabel, TaskLink, TimeEntry, User, Workspace)
from app.projects import DEFAULT_COLUMNS, _live, _project
from app.workspaces import member_workspace

router = APIRouter(prefix="/api/workspaces/{workspace_id}/projects/{project_id}/conversion")

TODO, DOING, REVIEW, DONE = DEFAULT_COLUMNS


def _admin(user: User) -> None:
    if not user.is_admin:
        raise HTTPException(403, "Só o administrador converte um projeto")


def _stage(columns: list[BoardColumn], task: Task) -> str:
    """A qual das colunas padrão o lugar do cartão corresponde: pelo nome e, sem nome conhecido, pela posição."""
    if task.done:
        return DONE
    index = next(i for i, c in enumerate(columns) if c.id == task.column_id)
    known = {name.lower(): name for name in DEFAULT_COLUMNS}
    name = columns[index].name.strip().lower()
    if name in known:
        return known[name]
    return TODO if index == 0 else DONE if index == len(columns) - 1 else DOING


def _folder_name(db: Session, workspace: Workspace, name: str) -> str:
    taken = {n.lower() for n in db.scalars(select(Folder.name).where(Folder.workspace_id == workspace.id))}
    base, number = name[:55], 2
    found = name[:60]
    while found.lower() in taken:
        found, number = f"{base} ({number})", number + 1
    return found


def _plan(db: Session, workspace: Workspace, project: Project) -> dict:
    columns = _live(db, BoardColumn, project.id)
    tasks = list(db.scalars(select(Task).where(Task.project_id == project.id).order_by(Task.position, Task.id)))
    by_id = {t.id: t for t in tasks}

    def root(task: Task) -> Task:
        while task.parent_id in by_id:
            task = by_id[task.parent_id]
        return task

    cards = [t for t in tasks if t.parent_id not in by_id and not t.archived]
    ids = [t.id for t in tasks]
    items = list(db.scalars(select(ChecklistItem).where(ChecklistItem.task_id.in_([c.id for c in cards]),
                                                        ChecklistItem.removed.is_(False)).order_by(ChecklistItem.id)))
    # Cartao com conversa, arquivo ou tempo vai junto como tarefa, para nada ficar escondido no quadro arquivado
    content = set()
    for model in (Comment, Attachment, TimeEntry):
        content |= set(db.scalars(select(model.task_id).where(model.task_id.in_(ids))))
    plan = []
    for card in cards:
        stage = _stage(columns, card)
        # Cartao com responsavel tambem fica, para a pessoa nao sumir
        keep = card.id in content or bool(card.assignee_ids)
        subtasks = [t for t in tasks if t.id != card.id and root(t).id == card.id]
        own = [i for i in items if i.task_id == card.id]
        stages = [_stage(columns, t) for t in subtasks] + [DONE if i.done else TODO for i in own] + ([stage] if keep else [])
        situation = "planejado" if all(s == TODO for s in stages) else "manutencao" if all(s == DONE for s in stages) else "andamento"
        plan.append({"card": card, "stage": stage, "situation": situation, "keep": keep, "subtasks": subtasks, "items": own})
    moved = {t.id for p in plan for t in p["subtasks"]} | {p["card"].id for p in plan if p["keep"]}
    return {"folder": _folder_name(db, workspace, project.name), "columns": columns, "projects": plan,
            "left": sum(1 for t in tasks if t.archived and t.id not in moved)}


@router.get("")
def preview(project_id: int, workspace: Workspace = Depends(member_workspace),
            user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    _admin(user)
    plan = _plan(db, workspace, _project(db, workspace, project_id))
    names = dict(db.execute(select(User.id, User.name)).all())
    return {"folder": plan["folder"], "left": plan["left"], "projects": [
        {"name": p["card"].title[:80], "situation": p["situation"], "responsible": ", ".join(names[i] for i in p["card"].assignee_ids) or None,
         "tasks": len(p["subtasks"]) + len(p["items"]) + p["keep"], "keeps_card": p["keep"]} for p in plan["projects"]]}


def _access(db: Session, project: Project, folder: Folder) -> None:
    """A pasta nasce com quem via o quadro: o acesso dele ou, se ele seguia a pasta, o dela."""
    source, rows = project, []
    if project.base_level is None and project.folder_id:
        source = db.get(Folder, project.folder_id)
        rows = db.scalars(select(FolderAccess).where(FolderAccess.folder_id == source.id))
    else:
        rows = db.scalars(select(ProjectAccess).where(ProjectAccess.project_id == project.id))
    folder.base_level = source.base_level
    db.add_all([FolderAccess(folder_id=folder.id, subject_type=r.subject_type, subject_id=r.subject_id, level=r.level,
                             keys=r.keys) for r in list(rows)])


@router.post("", status_code=201)
def convert(project_id: int, workspace: Workspace = Depends(member_workspace),
            user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    _admin(user)
    board = _project(db, workspace, project_id)
    plan = _plan(db, workspace, board)
    if not plan["projects"]:
        raise HTTPException(409, "Este projeto não tem cartões para converter")
    folder = Folder(workspace_id=workspace.id, name=plan["folder"])
    db.add(folder)
    db.flush()
    _access(db, board, folder)
    security.audit(db, user, "pasta_criada", folder.name, workspace_id=workspace.id)
    labels = {label.id: label for label in db.scalars(select(Label).where(Label.project_id == board.id))}
    moved: set[int] = set()
    for item in plan["projects"]:
        card = item["card"]
        creator = db.scalar(select(AuditLog.actor_id).where(AuditLog.action == "tarefa_criada", AuditLog.task_id == card.id)
                            .order_by(AuditLog.id).limit(1))
        description = card.description
        if len(card.title) > 80:
            description = f"{card.title}\n\n{description}".strip()
        project = Project(workspace_id=workspace.id, folder_id=folder.id, name=card.title[:80],
                          description=description or None, owner_id=creator or user.id)
        db.add(project)
        db.flush()
        columns = {name: BoardColumn(project_id=project.id, name=name, position=i) for i, name in enumerate(DEFAULT_COLUMNS)}
        db.add_all(columns.values())
        db.flush()
        security.audit(db, user, "projeto_criado", project.name, workspace_id=workspace.id, project_id=project.id,
                       detail=f'convertido do cartão TH-{card.id} do projeto "{board.name}"')
        position, copies = 0, {}
        keep = [(card, item["stage"])] if item["keep"] else []
        for task, stage in keep + [(t, _stage(plan["columns"], t)) for t in item["subtasks"]]:
            position += 1
            for row in list(db.scalars(select(TaskLabel).where(TaskLabel.task_id == task.id))):
                old = labels[row.label_id]
                if old.id not in copies:
                    copies[old.id] = Label(project_id=project.id, name=old.name, color=old.color, removed=old.removed)
                    db.add(copies[old.id])
                    db.flush()
                db.delete(row)
                db.add(TaskLabel(task_id=task.id, label_id=copies[old.id].id))
            task.project_id, task.column_id, task.position = project.id, columns[stage].id, position
            task.lane_id = task.sprint_id = task.parent_id = None
            moved.add(task.id)
            security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                           detail=f'veio do projeto "{board.name}" para o projeto "{project.name}"')
        for check in item["items"]:
            position += 1
            stage = DONE if check.done else TODO
            task = Task(project_id=project.id, column_id=columns[stage].id, title=check.text, position=position,
                        done=check.done)
            db.add(task)
            db.flush()
            # O cartao que foi junto nao fica com o item em dobro
            check.removed = item["keep"]
            security.audit(db, user, "tarefa_criada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                           detail=f"criou a tarefa de um item do checklist de TH-{card.id}")
    # Dependencia so existe dentro do mesmo projeto
    db.flush()
    for link in list(db.scalars(select(TaskLink).where(or_(TaskLink.task_id.in_(moved), TaskLink.other_id.in_(moved))))):
        if db.get(Task, link.task_id).project_id != db.get(Task, link.other_id).project_id:
            db.execute(delete(TaskLink).where(TaskLink.task_id == link.task_id, TaskLink.other_id == link.other_id))
    board.archived = True
    security.audit(db, user, "quadro_convertido", board.name, workspace_id=workspace.id, project_id=board.id,
                   detail=f'virou a pasta "{folder.name}" com {len(plan["projects"])} projeto(s)')
    db.commit()
    return {"folder_id": folder.id, "projects": len(plan["projects"])}
