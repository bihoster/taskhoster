"""Gerenciar usuarios: grupos e permissoes. Ninguem da nem tira o que nao tem."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import access, security
from app.db import get_db
from app.models import Grant, Group, GroupMember, Membership, User, Workspace
from app.schemas import Named

router = APIRouter(prefix="/api")


class GrantsIn(BaseModel):
    workspace_id: int | None = None
    keys: list[str] = Field(max_length=40)


def editor(user: User = Depends(security.current_user), db: Session = Depends(get_db)) -> User:
    access.require(db, user, "permissoes.editar")
    return user


def _group(db: Session, group_id: int) -> Group:
    group = db.get(Group, group_id)
    if not group:
        raise HTTPException(404, "Grupo não encontrado")
    return group


def _group_grants(db: Session, group_id: int) -> list[Grant]:
    return list(db.scalars(select(Grant).where(Grant.subject_type == "group", Grant.subject_id == group_id)))


def _require_all(db: Session, actor: User, grants: list[Grant]) -> None:
    """Mexer em quem esta num grupo e dar ou tirar tudo o que o grupo tem."""
    for grant in grants:
        access.require(db, actor, grant.key, grant.workspace_id)


@router.get("/access/me")
def my_access(user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    areas = db.scalars(select(Membership.workspace_id).where(Membership.user_id == user.id))
    return {"system": sorted(access.keys_for(db, user)),
            "areas": {str(wid): sorted(access.keys_for(db, user, wid)) for wid in areas}}


@router.get("/users/names")
def names(user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    """Lista curta para escolher pessoas, so para quem precisa dela."""
    needed = ("usuarios.gerenciar", "permissoes.editar", "area.participantes", "areas.criar")
    if not any(access.can_somewhere(db, user, key) for key in needed):
        raise HTTPException(403, "Você não pode listar usuários")
    return [{"id": u.id, "name": u.name, "email": u.email}
            for u in db.scalars(select(User).where(User.active).order_by(User.name))]


@router.get("/permissions/catalog")
def catalog(_: User = Depends(editor), db: Session = Depends(get_db)):
    return {"items": [{"key": key, "label": label, "description": text, "scope": scope}
                      for scope, keys in (("area", access.AREA_KEYS), ("system", access.SYSTEM_KEYS))
                      for key, (label, text) in keys.items()],
            "areas": [{"id": a.id, "name": a.name} for a in db.scalars(select(Workspace).order_by(Workspace.name))]}


def _subject(db: Session, kind: str, subject_id: int) -> User | Group:
    if kind not in ("user", "group"):
        raise HTTPException(404, "Não encontrado")
    subject = db.get(User if kind == "user" else Group, subject_id)
    if not subject:
        raise HTTPException(404, "Não encontrado")
    return subject


@router.get("/permissions/{kind}/{subject_id}")
def grants(kind: str, subject_id: int, _: User = Depends(editor), db: Session = Depends(get_db)):
    subject = _subject(db, kind, subject_id)
    direct = db.scalars(select(Grant).where(Grant.subject_type == kind, Grant.subject_id == subject_id))
    inherited = []
    if kind == "user":
        names = {g.id: g.name for g in db.scalars(select(Group))}
        inherited = [{"key": g.key, "workspace_id": g.workspace_id, "group": names[g.subject_id]}
                     for g in access.grants_of(db, subject) if g.subject_type == "group"]
    return {"direct": [{"key": g.key, "workspace_id": g.workspace_id} for g in direct], "inherited": inherited}


@router.put("/permissions/{kind}/{subject_id}", status_code=204)
def set_grants(kind: str, subject_id: int, data: GrantsIn, actor: User = Depends(editor),
               db: Session = Depends(get_db)):
    subject = _subject(db, kind, subject_id)
    if kind == "user" and subject.is_admin:
        raise HTTPException(400, "O administrador já tem todas as permissões")
    area = None
    if data.workspace_id is not None:
        area = db.get(Workspace, data.workspace_id)
        if not area:
            raise HTTPException(404, "Área não encontrada")
    allowed = access.AREA_KEYS if area else access.CATALOG
    if not set(data.keys) <= set(allowed):
        raise HTTPException(400, "Permissão inválida para este alcance")
    query = select(Grant).where(Grant.subject_type == kind, Grant.subject_id == subject_id,
                                Grant.workspace_id == data.workspace_id)
    current = {g.key: g for g in db.scalars(query)}
    added, removed = set(data.keys) - set(current), set(current) - set(data.keys)
    for key in added | removed:
        access.require(db, actor, key, data.workspace_id)
    for key in removed:
        db.delete(current[key])
    db.add_all(Grant(subject_type=kind, subject_id=subject_id, workspace_id=data.workspace_id, key=key)
               for key in added)
    if added or removed:
        who = subject.email if kind == "user" else subject.name
        changes = [f"deu “{access.CATALOG[k][0]}”" for k in sorted(added)] + \
                  [f"tirou “{access.CATALOG[k][0]}”" for k in sorted(removed)]
        security.audit(db, actor, "permissoes_alteradas", who, workspace_id=data.workspace_id,
                       detail=", ".join(changes))
        db.commit()


@router.get("/groups")
def groups(_: User = Depends(editor), db: Session = Depends(get_db)):
    members: dict[int, list[int]] = {}
    for row in db.scalars(select(GroupMember)):
        members.setdefault(row.group_id, []).append(row.user_id)
    return [{"id": g.id, "name": g.name, "is_default": g.is_default, "members": members.get(g.id, [])}
            for g in db.scalars(select(Group).order_by(Group.is_default.desc(), Group.name))]


@router.post("/groups", status_code=201)
def new_group(data: Named, actor: User = Depends(editor), db: Session = Depends(get_db)):
    if db.scalar(select(Group).where(Group.name == data.name)):
        raise HTTPException(409, "Já existe um grupo com este nome")
    group = Group(name=data.name)
    db.add(group)
    security.audit(db, actor, "grupo_criado", group.name)
    db.commit()
    return {"id": group.id, "name": group.name, "is_default": False, "members": []}


@router.delete("/groups/{group_id}", status_code=204)
def delete_group(group_id: int, actor: User = Depends(editor), db: Session = Depends(get_db)):
    group = _group(db, group_id)
    if group.is_default:
        raise HTTPException(400, "Este grupo não pode ser excluído")
    _require_all(db, actor, _group_grants(db, group.id))
    db.execute(delete(Grant).where(Grant.subject_type == "group", Grant.subject_id == group.id))
    db.execute(delete(GroupMember).where(GroupMember.group_id == group.id))
    security.audit(db, actor, "grupo_excluido", group.name)
    db.delete(group)
    db.commit()


@router.put("/groups/{group_id}/members/{user_id}", status_code=204)
def add_to_group(group_id: int, user_id: int, actor: User = Depends(editor), db: Session = Depends(get_db)):
    group, user = _group(db, group_id), db.get(User, user_id)
    if not user or group.is_default:
        raise HTTPException(404, "Não encontrado")
    _require_all(db, actor, _group_grants(db, group.id))
    if not db.get(GroupMember, (group.id, user.id)):
        db.add(GroupMember(group_id=group.id, user_id=user.id))
        security.audit(db, actor, "grupo_membro_incluido", f"{user.email} em {group.name}")
        db.commit()


@router.delete("/groups/{group_id}/members/{user_id}", status_code=204)
def remove_from_group(group_id: int, user_id: int, actor: User = Depends(editor), db: Session = Depends(get_db)):
    group = _group(db, group_id)
    row = db.get(GroupMember, (group.id, user_id))
    if row:
        _require_all(db, actor, _group_grants(db, group.id))
        db.delete(row)
        security.audit(db, actor, "grupo_membro_removido", f"{db.get(User, user_id).email} de {group.name}")
        db.commit()
