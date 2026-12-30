"""O que vive dentro do cartao: etiquetas, checklist e copia. Toda rota confere se o item e daquela area."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import access, security
from app.db import get_db
from app.models import BoardColumn, Checklist, ChecklistItem, Label, Task, TaskLabel, User, Workspace
from app.projects import _cell, _column, _live, _next_position, _place, _project, _task
from app.recurrence import copy_checklists
from app.schemas import ChecklistGroupOut, ChecklistName, ChecklistOut, ColumnOut, ItemPatch, Named, LabelData, LabelOut, NewItem, TaskOut
from app.workspaces import member_workspace

router = APIRouter(prefix="/api/workspaces/{workspace_id}")


def _label(db: Session, project_id: int, label_id: int) -> Label:
    label = db.get(Label, label_id)
    if not label or label.project_id != project_id or label.removed:
        raise HTTPException(404, "Etiqueta não encontrada")
    return label


def _item(db: Session, task_id: int, item_id: int) -> ChecklistItem:
    item = db.get(ChecklistItem, item_id)
    if not item or item.task_id != task_id or item.removed:
        raise HTTPException(404, "Item não encontrado")
    return item


def _list(db: Session, task_id: int, list_id: int) -> Checklist:
    found = db.get(Checklist, list_id)
    if not found or found.task_id != task_id or found.removed:
        raise HTTPException(404, "Checklist não encontrado")
    return found


def _free_name(db: Session, project_id: int, name: str, own: int | None = None) -> None:
    query = select(Label).where(Label.project_id == project_id, Label.removed.is_(False))
    if any(o.id != own and o.name.lower() == name.lower() for o in db.scalars(query)):
        raise HTTPException(409, "Já existe uma etiqueta com este nome")


@router.post("/projects/{project_id}/labels", response_model=LabelOut, status_code=201)
def new_label(project_id: int, data: LabelData, workspace: Workspace = Depends(member_workspace),
              user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "tarefa.editar", workspace.id)
    project = _project(db, workspace, project_id)
    _free_name(db, project.id, data.name)
    label = Label(project_id=project.id, name=data.name, color=data.color)
    db.add(label)
    security.audit(db, user, "etiqueta_criada", f"{project.name}: {label.name}", workspace_id=workspace.id)
    db.commit()
    return label


@router.patch("/projects/{project_id}/labels/{label_id}", response_model=LabelOut)
def change_label(project_id: int, label_id: int, data: LabelData, workspace: Workspace = Depends(member_workspace),
                 user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "tarefa.editar", workspace.id)
    project = _project(db, workspace, project_id)
    label = _label(db, project.id, label_id)
    if (label.name, label.color) == (data.name, data.color):
        return label
    _free_name(db, project.id, data.name, label.id)
    security.audit(db, user, "etiqueta_alterada", f"{project.name}: {data.name}", workspace_id=workspace.id,
                   detail=f'era "{label.name}" ({label.color}), ficou "{data.name}" ({data.color})')
    label.name, label.color = data.name, data.color
    db.commit()
    return label


@router.delete("/projects/{project_id}/labels/{label_id}", status_code=204)
def delete_label(project_id: int, label_id: int, workspace: Workspace = Depends(member_workspace),
                 user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    project = _project(db, workspace, project_id)
    label = _label(db, project.id, label_id)
    # A linha fica: o historico continua fazendo sentido
    label.removed = True
    security.audit(db, user, "etiqueta_excluida", f"{project.name}: {label.name}", workspace_id=workspace.id)
    db.commit()


def _toggle_label(db: Session, user: User, workspace: Workspace, task_id: int, label_id: int, on: bool) -> None:
    access.require(db, user, "tarefa.editar", workspace.id)
    task = _task(db, workspace, task_id)
    label = _label(db, task.project_id, label_id)
    row = db.get(TaskLabel, (task.id, label.id))
    if bool(row) == on:
        return
    db.add(TaskLabel(task_id=task.id, label_id=label.id)) if on else db.delete(row)
    security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                   detail=f'{"colocou" if on else "tirou"} a etiqueta "{label.name}"')
    db.commit()


@router.put("/tasks/{task_id}/labels/{label_id}", status_code=204)
def add_task_label(task_id: int, label_id: int, workspace: Workspace = Depends(member_workspace),
                   user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    _toggle_label(db, user, workspace, task_id, label_id, True)


@router.delete("/tasks/{task_id}/labels/{label_id}", status_code=204)
def remove_task_label(task_id: int, label_id: int, workspace: Workspace = Depends(member_workspace),
                      user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    _toggle_label(db, user, workspace, task_id, label_id, False)


def _items(db: Session, task_id: int) -> list[ChecklistItem]:
    query = select(ChecklistItem).where(ChecklistItem.task_id == task_id, ChecklistItem.removed.is_(False))
    return list(db.scalars(query.order_by(ChecklistItem.id)))


def _lists(db: Session, task_id: int) -> list[Checklist]:
    query = select(Checklist).where(Checklist.task_id == task_id, Checklist.removed.is_(False))
    return list(db.scalars(query.order_by(Checklist.id)))


@router.get("/tasks/{task_id}/checklists", response_model=list[ChecklistGroupOut])
def checklists(task_id: int, workspace: Workspace = Depends(member_workspace), db: Session = Depends(get_db)):
    task = _task(db, workspace, task_id)
    items = _items(db, task.id)
    return [{"id": found.id, "name": found.name, "items": [i for i in items if i.checklist_id == found.id]}
            for found in _lists(db, task.id)]


@router.post("/tasks/{task_id}/checklists", response_model=ChecklistGroupOut, status_code=201)
def new_checklist(task_id: int, data: ChecklistName, workspace: Workspace = Depends(member_workspace),
                  user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "tarefa.editar", workspace.id)
    task = _task(db, workspace, task_id)
    found = Checklist(task_id=task.id, name=data.name)
    db.add(found)
    security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                   detail=f'criou o checklist "{data.name}"')
    db.commit()
    return {"id": found.id, "name": found.name, "items": []}


@router.patch("/tasks/{task_id}/checklists/{list_id}", status_code=204)
def rename_checklist(task_id: int, list_id: int, data: ChecklistName, workspace: Workspace = Depends(member_workspace),
                     user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "tarefa.editar", workspace.id)
    task = _task(db, workspace, task_id)
    found = _list(db, task.id, list_id)
    if data.name != found.name:
        security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                       detail=f'renomeou o checklist "{found.name}" para "{data.name}"')
        found.name = data.name
        db.commit()


@router.delete("/tasks/{task_id}/checklists/{list_id}", status_code=204)
def delete_checklist(task_id: int, list_id: int, workspace: Workspace = Depends(member_workspace),
                     user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "tarefa.editar", workspace.id)
    task = _task(db, workspace, task_id)
    found = _list(db, task.id, list_id)
    # As linhas ficam, como nas etiquetas: o historico continua fazendo sentido
    found.removed = True
    for item in _items(db, task.id):
        if item.checklist_id == found.id:
            item.removed = True
    security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                   detail=f'excluiu o checklist "{found.name}"')
    db.commit()


@router.post("/tasks/{task_id}/checklist", response_model=ChecklistOut, status_code=201)
def new_item(task_id: int, data: NewItem, workspace: Workspace = Depends(member_workspace),
             user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "tarefa.editar", workspace.id)
    task = _task(db, workspace, task_id)
    if data.checklist_id is not None:
        found = _list(db, task.id, data.checklist_id)
    else:
        existing = _lists(db, task.id)
        found = existing[0] if existing else Checklist(task_id=task.id, name="Checklist")
        db.add(found)
        db.flush()
    item = ChecklistItem(task_id=task.id, checklist_id=found.id, text=data.text)
    db.add(item)
    security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                   detail=f'adicionou o item "{data.text}" ao checklist "{found.name}"')
    db.commit()
    return item


@router.patch("/tasks/{task_id}/checklist/{item_id}", response_model=ChecklistOut)
def change_item(task_id: int, item_id: int, data: ItemPatch, workspace: Workspace = Depends(member_workspace),
                user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "tarefa.editar", workspace.id)
    task = _task(db, workspace, task_id)
    item = _item(db, task.id, item_id)
    if data.done != item.done:
        item.done = data.done
        security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                       detail=f'{"marcou" if data.done else "desmarcou"} o item "{item.text}" do checklist')
        db.commit()
    return item


@router.delete("/tasks/{task_id}/checklist/{item_id}", status_code=204)
def delete_item(task_id: int, item_id: int, workspace: Workspace = Depends(member_workspace),
                user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "tarefa.editar", workspace.id)
    task = _task(db, workspace, task_id)
    item = _item(db, task.id, item_id)
    item.removed = True
    security.audit(db, user, "tarefa_alterada", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                   detail=f'tirou o item "{item.text}" do checklist')
    db.commit()


def _duplicate(db: Session, task: Task, column_id: int, title: str) -> Task:
    """Copia do cartao com etiquetas e checklists, no fim da coluna."""
    fields = ("project_id", "lane_id", "description", "assignee_ids", "due", "priority", "kind", "cover", "requester", "start", "points")
    copy = Task(column_id=column_id, title=title, position=_next_position(db, task.project_id),
                **{name: getattr(task, name) for name in fields})
    db.add(copy)
    db.flush()
    for label_id in db.scalars(select(TaskLabel.label_id).where(TaskLabel.task_id == task.id)):
        db.add(TaskLabel(task_id=copy.id, label_id=label_id))
    copy_checklists(db, task.id, copy.id, keep_done=True)
    return copy


@router.post("/projects/{project_id}/columns/{column_id}/copy", response_model=ColumnOut, status_code=201)
def copy_column(project_id: int, column_id: int, data: Named, workspace: Workspace = Depends(member_workspace),
                user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    """Lista nova com copia dos cartoes que estao na original."""
    access.require(db, user, "projeto.criar", workspace.id)
    access.require(db, user, "tarefa.criar", workspace.id)
    project = _project(db, workspace, project_id)
    source = _column(db, project.id, column_id)
    columns = _live(db, BoardColumn, project.id)
    if any(c.name.lower() == data.name.lower() for c in columns):
        raise HTTPException(409, "Já existe uma coluna com este nome")
    column = BoardColumn(project_id=project.id, name=data.name, position=0)
    # A ultima lista e a das concluidas, entao a copia nunca passa a ser a ultima
    columns.insert(min(columns.index(source) + 1, len(columns) - 1), column)
    for position, item in enumerate(columns):
        item.position = position
    db.add(column)
    db.flush()
    security.audit(db, user, "coluna_criada", f"{project.name}: {column.name}", workspace_id=workspace.id,
                   detail=f'cópia de "{source.name}"')
    cards = select(Task).where(Task.project_id == project.id, Task.column_id == source.id, Task.archived.is_not(True))
    for task in list(db.scalars(cards.order_by(Task.position, Task.id))):
        copy = _duplicate(db, task, column.id, task.title)
        security.audit(db, user, "tarefa_criada", f"TH-{copy.id}", workspace_id=workspace.id, task_id=copy.id,
                       detail=f"criou a tarefa como cópia de TH-{task.id}")
    db.commit()
    return column


@router.post("/tasks/{task_id}/copy", response_model=TaskOut, status_code=201)
def copy_task(task_id: int, workspace: Workspace = Depends(member_workspace),
              user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    """Copia tudo menos comentarios, anexos e historico. A copia entra logo abaixo do original."""
    access.require(db, user, "tarefa.criar", workspace.id)
    task = _task(db, workspace, task_id)
    cell = _cell(db, task.project_id, task.column_id, task.lane_id)
    after = cell[cell.index(task) + 1:]
    copy = _duplicate(db, task, task.column_id, f"{task.title[:191]} (cópia)")
    _place(db, copy, after[0].id if after else None)
    security.audit(db, user, "tarefa_criada", f"TH-{copy.id}", workspace_id=workspace.id, task_id=copy.id,
                   detail=f"criou a tarefa como cópia de TH-{task.id}")
    db.commit()
    return copy
