"""Acesso por quadro. Cada pessoa ou grupo pode ter um nível próprio no quadro; o restante da área segue as permissões
da área ou tem também um nível. Sem acesso, a pessoa não sabe que o quadro existe; o administrador também não, mas
pode se incluir, e isso fica registrado. A conferência de cada rota está em `member_workspace`."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import access, security
from app.db import get_db
from app.membership import open_projects, people_of, sees_project
from app.models import Folder, Group, GroupMember, Project, ProjectAccess, User, Workspace
from app.projects import manages
from app.workspaces import member_workspace

router = APIRouter(prefix="/api/workspaces/{workspace_id}")


class Entry(BaseModel):
    id: int
    level: int = Field(ge=1, le=4)
    # Personalizar: com a lista, o nivel vira "ver" mais os itens marcados
    keys: list[str] | None = Field(default=None, max_length=20)


class BoardAccess(BaseModel):
    # Vazio: o quadro segue as permissões da área
    base_level: int | None = Field(default=None, ge=0, le=3)
    users: list[Entry] = Field(default=[], max_length=500)
    groups: list[Entry] = Field(default=[], max_length=200)


def _board(db: Session, workspace: Workspace, project_id: int) -> Project:
    project = db.get(Project, project_id)
    if not project or project.workspace_id != workspace.id:
        raise HTTPException(404, "Projeto não encontrado")
    return project


def _managed(db: Session, user: User, workspace: Workspace, project_id: int) -> Project:
    project = _board(db, workspace, project_id)
    if not manages(db, user, project):
        raise HTTPException(403, "Só o gestor do projeto ou quem configura a área muda o acesso")
    return project


def listed(db: Session, model, target, target_id: int, kind: str) -> dict[int, tuple[int, str | None]]:
    """Quem tem nivel proprio num quadro (ProjectAccess) ou numa pasta (FolderAccess)."""
    rows = db.execute(select(model.subject_id, model.level, model.keys).where(target == target_id, model.subject_type == kind))
    return {subject: (level, keys) for subject, level, keys in rows}


def _entries(entries: list[Entry]) -> dict[int, tuple[int, str | None]]:
    found = {}
    for entry in entries:
        if entry.keys is None:
            found[entry.id] = (entry.level, None)
        elif set(entry.keys) <= access.BOARD_KEYS:
            found[entry.id] = (1, ",".join(sorted(set(entry.keys))))
        else:
            raise HTTPException(400, "Item desconhecido")
    return found


def read_access(db: Session, workspace: Workspace, model, target, target_id: int, base_level: int | None) -> dict:
    people = db.scalars(select(User).where(User.active, people_of(db, workspace.id)).order_by(User.name))
    groups = db.scalars(select(Group).where(Group.is_default.is_(False)).order_by(Group.name))
    entries = lambda kind: [{"id": i, "level": level, **({} if keys is None else {"keys": [k for k in keys.split(",") if k]})}
                            for i, (level, keys) in sorted(listed(db, model, target, target_id, kind).items())]
    return {"base_level": base_level, "users": entries("user"), "groups": entries("group"),
            "people": [{"id": p.id, "name": p.name, "email": p.email} for p in people],
            "all_groups": [{"id": g.id, "name": g.name} for g in groups]}


def write_access(db: Session, user: User, workspace: Workspace, model, field: str, item, data: BoardAccess,
                 inherits: str) -> str | None:
    """Grava o acesso de um quadro ou pasta. Devolve o resumo para a auditoria, ou None se nada mudou."""
    target = getattr(model, field)
    users, groups = _entries(data.users), _entries(data.groups)
    area = set(db.scalars(select(User.id).where(people_of(db, workspace.id))))
    if not set(users) <= area | set(listed(db, model, target, item.id, "user")):
        raise HTTPException(400, "Só quem participa da área entra aqui")
    if set(groups) - set(db.scalars(select(Group.id).where(Group.is_default.is_(False)))):
        raise HTTPException(404, "Grupo não encontrado")
    # Quem muda o acesso nao se tranca para fora: com niveis proprios fica gestor, e seguindo a area tambem, se era o
    # nivel de gestor que dava a ele este poder
    if data.base_level is not None or not access.can(db, user, "area.configurar", workspace.id):
        mine = set(db.scalars(select(GroupMember.group_id).where(GroupMember.user_id == user.id)))
        if not any(groups.get(group, (0, None))[0] == 4 for group in mine):
            users[user.id] = (4, None)
    if item.base_level == data.base_level and users == listed(db, model, target, item.id, "user") \
            and groups == listed(db, model, target, item.id, "group"):
        return None
    db.execute(delete(model).where(target == item.id))
    for kind, found in (("user", users), ("group", groups)):
        db.add_all([model(**{field: item.id}, subject_type=kind, subject_id=i, level=level, keys=keys)
                    for i, (level, keys) in found.items()])
    item.base_level = data.base_level
    rest = inherits if data.base_level is None else access.LEVELS[data.base_level]
    return f"restante da área: {rest}; {len(users)} pessoa(s) e {len(groups)} grupo(s) com nível próprio"


@router.get("/projects/{project_id}/access")
def board_access(project_id: int, workspace: Workspace = Depends(member_workspace),
                 user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    project = _managed(db, user, workspace, project_id)
    folder = db.get(Folder, project.folder_id) if project.folder_id else None
    return read_access(db, workspace, ProjectAccess, ProjectAccess.project_id, project.id, project.base_level) \
        | {"folder": folder.name if folder else None}


@router.put("/projects/{project_id}/access", status_code=204)
def set_board_access(project_id: int, data: BoardAccess, workspace: Workspace = Depends(member_workspace),
                     user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    project = _managed(db, user, workspace, project_id)
    inherits = "segue a pasta" if project.folder_id else "segue as permissões da área"
    detail = write_access(db, user, workspace, ProjectAccess, "project_id", project, data, inherits)
    if detail is None:
        return
    security.audit(db, user, "quadro_visibilidade", project.name, workspace_id=workspace.id, detail=detail)
    db.commit()


def _require_admin(user: User) -> None:
    if not user.is_admin:
        raise HTTPException(403, "Só o administrador")


@router.get("/restricted-boards")
def restricted_boards(workspace: Workspace = Depends(member_workspace), user: User = Depends(security.current_user),
                      db: Session = Depends(get_db)):
    """Os quadros restritos que o administrador não vê, só com o nome, para poder se incluir."""
    _require_admin(user)
    found = db.scalars(select(Project).where(Project.workspace_id == workspace.id, Project.deleted.is_not(True),
                                               Project.id.not_in(open_projects(user.id)))
                       .order_by(Project.name))
    return [{"id": p.id, "name": p.name} for p in found]


@router.post("/restricted-boards/{board_id}/join", status_code=204)
def join_board(board_id: int, workspace: Workspace = Depends(member_workspace),
               user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    _require_admin(user)
    project = _board(db, workspace, board_id)
    if project.deleted:
        raise HTTPException(404, "Projeto não encontrado")
    if sees_project(db, project.id, user.id):
        return
    db.add(ProjectAccess(project_id=project.id, subject_type="user", subject_id=user.id, level=4))
    security.audit(db, user, "quadro_incluiu_se", project.name, workspace_id=workspace.id, project_id=project.id)
    db.commit()
