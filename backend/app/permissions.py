"""Gerenciar usuarios: grupos e permissoes. Ninguem da nem tira o que nao tem."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import access, security
from app.db import get_db
from app.membership import areas_of, groups_in, takes_part
from app.models import FolderAccess, Grant, Group, GroupArea, GroupMember, Membership, ProjectAccess, User, Workspace
from app.schemas import Named

router = APIRouter(prefix="/api")


class GrantsIn(BaseModel):
    workspace_id: int | None = None
    keys: list[str] = Field(max_length=40)


def editor(user: User = Depends(security.current_user), db: Session = Depends(get_db)) -> User:
    access.require(db, user, "permissoes.editar")
    return user


def _require_scope(db: Session, actor: User, workspace_id: int | None) -> None:
    """Quem edita permissões no sistema mexe em tudo; quem administra uma área, só no que é dela."""
    if access.can(db, actor, "permissoes.editar"):
        return
    if workspace_id is None or not takes_part(db, workspace_id, actor.id):
        access.require(db, actor, "permissoes.editar")
    access.require(db, actor, "area.permissoes", workspace_id)


def _require_subject(db: Session, actor: User, kind: str, subject: User | Group, workspace_id: int | None) -> None:
    """O administrador de área só alcança membros e grupos da própria área."""
    _require_scope(db, actor, workspace_id)
    if access.can(db, actor, "permissoes.editar"):
        return
    inside = takes_part(db, workspace_id, subject.id) if kind == "user" else db.get(GroupArea, (subject.id, workspace_id)) is not None
    if not inside:
        raise HTTPException(404, "Não encontrado")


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
    areas = db.scalars(areas_of(user.id))
    return {"system": sorted(access.keys_for(db, user)),
            "areas": {str(wid): sorted(access.keys_for(db, user, wid)) for wid in areas}}


@router.get("/users/{user_id}/areas")
def person_areas(user_id: int, actor: User = Depends(security.current_user), db: Session = Depends(get_db)):
    """As áreas em que quem pede pode incluir ou remover a pessoa, e onde ela já está, direto ou por grupo."""
    if not db.get(User, user_id):
        raise HTTPException(404, "Pessoa não encontrada")
    query = select(Workspace).where(Workspace.archived.is_not(True)).order_by(Workspace.name)
    if not actor.is_admin:
        query = query.where(Workspace.id.in_(areas_of(actor.id)))
    areas = [w for w in db.scalars(query) if access.can(db, actor, "area.participantes", w.id)]
    if not areas:
        raise HTTPException(403, "Você não pode incluir pessoas em áreas")
    # Aqui é o convite em si, que numa área pública continua guardado para quando ela voltar a ser privada
    invited = set(db.scalars(select(Membership.workspace_id).where(Membership.user_id == user_id)))
    return [{"id": w.id, "name": w.name, "color": w.color, "symbol": w.symbol, "icon_url": w.icon_url,
             "public": bool(w.public), "member": w.id in invited,
             "groups": groups_in(db, w.id).get(user_id, [])} for w in areas]


@router.get("/users/names")
def names(user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    """Lista curta para escolher pessoas, so para quem precisa dela."""
    needed = ("usuarios.gerenciar", "permissoes.editar", "area.participantes", "areas.criar")
    if not any(access.can_somewhere(db, user, key) for key in needed):
        raise HTTPException(403, "Você não pode listar usuários")
    return [{"id": u.id, "name": u.name, "email": u.email}
            for u in db.scalars(select(User).where(User.active).order_by(User.name))]


@router.get("/permissions/catalog")
def catalog(actor: User = Depends(security.current_user), db: Session = Depends(get_db)):
    if not (access.can(db, actor, "permissoes.editar") or access.can_somewhere(db, actor, "area.permissoes")):
        access.require(db, actor, "permissoes.editar")
    return {"items": [{"key": key, "label": label, "description": text, "scope": scope}
                      for scope, keys in (("area", access.AREA_KEYS), ("system", access.SYSTEM_KEYS))
                      for key, (label, text) in keys.items()]}


def _subject(db: Session, kind: str, subject_id: int) -> User | Group:
    if kind not in ("user", "group"):
        raise HTTPException(404, "Não encontrado")
    subject = db.get(User if kind == "user" else Group, subject_id)
    if not subject:
        raise HTTPException(404, "Não encontrado")
    return subject


@router.get("/permissions/{kind}/{subject_id}")
def grants(kind: str, subject_id: int, workspace_id: int | None = None,
           actor: User = Depends(security.current_user), db: Session = Depends(get_db)):
    subject = _subject(db, kind, subject_id)
    _require_subject(db, actor, kind, subject, workspace_id)
    direct = db.scalars(select(Grant).where(Grant.subject_type == kind, Grant.subject_id == subject_id))
    inherited = []
    if kind == "user":
        names = {g.id: g.name for g in db.scalars(select(Group))}
        inherited = [{"key": g.key, "workspace_id": g.workspace_id, "group": names[g.subject_id]}
                     for g in access.grants_of(db, subject) if g.subject_type == "group"]
    rows = [{"key": g.key, "workspace_id": g.workspace_id} for g in direct]
    if not access.can(db, actor, "permissoes.editar"):
        # De fora da área, só o padrão que vale nela; nada de outras áreas nem do sistema
        def here(row):
            return row["workspace_id"] == workspace_id or (row["workspace_id"] is None and row["key"] in access.AREA_KEYS)
        rows, inherited = [r for r in rows if here(r)], [r for r in inherited if here(r)]
    return {"direct": rows, "inherited": inherited}


@router.put("/permissions/{kind}/{subject_id}", status_code=204)
def set_grants(kind: str, subject_id: int, data: GrantsIn, actor: User = Depends(security.current_user),
               db: Session = Depends(get_db)):
    subject = _subject(db, kind, subject_id)
    _require_subject(db, actor, kind, subject, data.workspace_id)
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


def _linked(db: Session, group_id: int) -> list[int]:
    return list(db.scalars(select(GroupArea.workspace_id).where(GroupArea.group_id == group_id)))


def _own_area(db: Session, actor: User, workspace_id: int, *keys: str) -> Workspace:
    """A área de que quem pede participa (o administrador, qualquer uma) e tem uma das permissões."""
    area = db.get(Workspace, workspace_id)
    if not area or not (actor.is_admin or takes_part(db, workspace_id, actor.id)):
        raise HTTPException(404, "Área não encontrada")
    if not any(access.can(db, actor, key, workspace_id) for key in keys):
        access.require(db, actor, keys[0], workspace_id)
    return area


def _require_areas(db: Session, actor: User, group_id: int) -> None:
    """Mexer em quem está num grupo é incluir ou tirar gente das áreas dele."""
    for workspace_id in _linked(db, group_id):
        _own_area(db, actor, workspace_id, "area.participantes")


def _group_out(db: Session, group: Group, members: list[int]) -> dict:
    return {"id": group.id, "name": group.name, "is_default": group.is_default, "members": members,
            "areas": _linked(db, group.id)}


def _members(db: Session) -> dict[int, list[int]]:
    found: dict[int, list[int]] = {}
    for row in db.scalars(select(GroupMember)):
        found.setdefault(row.group_id, []).append(row.user_id)
    return found


@router.get("/groups")
def groups(_: User = Depends(editor), db: Session = Depends(get_db)):
    members = _members(db)
    return [_group_out(db, g, members.get(g.id, []))
            for g in db.scalars(select(Group).order_by(Group.is_default.desc(), Group.name))]


@router.get("/workspaces/{workspace_id}/groups")
def area_groups(workspace_id: int, actor: User = Depends(security.current_user), db: Session = Depends(get_db)):
    """Os grupos do sistema; cada um diz em que áreas entra."""
    keys = ["area.participantes", "area.permissoes"]
    if access.can(db, actor, "permissoes.editar"):
        keys.append("permissoes.editar")
    _own_area(db, actor, workspace_id, *keys)
    members = _members(db)
    return [_group_out(db, g, members.get(g.id, []))
            for g in db.scalars(select(Group).where(Group.is_default.is_(False)).order_by(Group.name))]


@router.put("/workspaces/{workspace_id}/groups/{group_id}", status_code=204)
def add_group_to_area(workspace_id: int, group_id: int, actor: User = Depends(security.current_user),
                      db: Session = Depends(get_db)):
    area = _own_area(db, actor, workspace_id, "area.participantes")
    group = _group(db, group_id)
    if group.is_default:
        raise HTTPException(400, "Este grupo já vale para todos")
    if not db.get(GroupArea, (group.id, area.id)):
        db.add(GroupArea(group_id=group.id, workspace_id=area.id))
        security.audit(db, actor, "grupo_incluido_na_area", group.name, workspace_id=area.id)
        db.commit()


@router.delete("/workspaces/{workspace_id}/groups/{group_id}", status_code=204)
def remove_group_from_area(workspace_id: int, group_id: int, actor: User = Depends(security.current_user),
                           db: Session = Depends(get_db)):
    area = _own_area(db, actor, workspace_id, "area.participantes")
    row = db.get(GroupArea, (group_id, area.id))
    if not row:
        return
    group = _group(db, group_id)
    # As permissões do grupo nesta área saem junto, para não voltarem sozinhas se ele for incluído de novo
    grants = [g for g in _group_grants(db, group.id) if g.workspace_id == area.id]
    _require_all(db, actor, grants)
    for grant in grants:
        db.delete(grant)
    db.delete(row)
    security.audit(db, actor, "grupo_removido_da_area", group.name, workspace_id=area.id)
    db.commit()


@router.post("/groups", status_code=201)
def new_group(data: Named, actor: User = Depends(editor), db: Session = Depends(get_db)):
    if db.scalar(select(Group).where(Group.name == data.name)):
        raise HTTPException(409, "Já existe um grupo com este nome")
    group = Group(name=data.name)
    db.add(group)
    security.audit(db, actor, "grupo_criado", group.name)
    db.commit()
    return _group_out(db, group, [])


@router.delete("/groups/{group_id}", status_code=204)
def delete_group(group_id: int, actor: User = Depends(editor), db: Session = Depends(get_db)):
    group = _group(db, group_id)
    if group.is_default:
        raise HTTPException(400, "Este grupo não pode ser excluído")
    _require_all(db, actor, _group_grants(db, group.id))
    _require_areas(db, actor, group.id)
    db.execute(delete(Grant).where(Grant.subject_type == "group", Grant.subject_id == group.id))
    db.execute(delete(GroupMember).where(GroupMember.group_id == group.id))
    db.execute(delete(GroupArea).where(GroupArea.group_id == group.id))
    db.execute(delete(ProjectAccess).where(ProjectAccess.subject_type == "group", ProjectAccess.subject_id == group.id))
    db.execute(delete(FolderAccess).where(FolderAccess.subject_type == "group", FolderAccess.subject_id == group.id))
    security.audit(db, actor, "grupo_excluido", group.name)
    db.delete(group)
    db.commit()


@router.put("/groups/{group_id}/members/{user_id}", status_code=204)
def add_to_group(group_id: int, user_id: int, actor: User = Depends(editor), db: Session = Depends(get_db)):
    group, user = _group(db, group_id), db.get(User, user_id)
    if not user or group.is_default:
        raise HTTPException(404, "Não encontrado")
    _require_all(db, actor, _group_grants(db, group.id))
    _require_areas(db, actor, group.id)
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
        _require_areas(db, actor, group.id)
        db.delete(row)
        security.audit(db, actor, "grupo_membro_removido", f"{db.get(User, user_id).email} de {group.name}")
        db.commit()
