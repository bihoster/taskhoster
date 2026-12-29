"""Areas de trabalho. Criar, configurar e mexer em quem participa pede permissao; cada pessoa enxerga so as suas."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Header, Request, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import access, security
from app import db as database
from app.appearance import MAX_BYTES, MEDIA, SIGNATURES
from app.db import get_db
from app.membership import areas_of, groups_in, people_of, sees_project, takes_part
from app.models import Grant, Membership, Project, Task, User, Workspace
from app.schemas import MemberOut, NewMember, NewWorkspace, UserOut, WorkspaceOut, WorkspacePatch

router = APIRouter(prefix="/api/workspaces")


def _free_name(db: Session, name: str) -> None:
    if db.scalar(select(Workspace).where(Workspace.name == name)):
        raise HTTPException(409, "Já existe uma área com este nome")


def create_workspace(db: Session, name: str, creator: User, **fields) -> Workspace:
    _free_name(db, name)
    workspace = Workspace(name=name, **fields)
    db.add(workspace)
    db.flush()
    db.add(Membership(workspace_id=workspace.id, user_id=creator.id))
    security.audit(db, creator, "area_criada", name, workspace_id=workspace.id)
    # Como no Trello e no Notion, quem cria cuida da propria area
    if not creator.is_admin:
        db.add_all(Grant(subject_type="user", subject_id=creator.id, workspace_id=workspace.id, key=key)
                   for key in ("area.configurar", "area.participantes"))
    return workspace


def member_workspace(request: Request, workspace_id: int, user: User = Depends(security.current_user),
                     db: Session = Depends(get_db)) -> Workspace:
    """Toda rota que mexe no conteudo de uma area passa por aqui. Quem nao participa recebe o mesmo 404 de uma
    area que nao existe, inclusive o administrador, que precisa se incluir (e isso fica registrado). O mesmo vale
    para o quadro restrito: qualquer rota com o numero dele, ou de uma tarefa dele, passa por esta conferencia."""
    workspace = db.get(Workspace, workspace_id)
    if not workspace or workspace.archived or not takes_part(db, workspace_id, user.id):
        raise HTTPException(404, "Área não encontrada")
    for key, missing in (("project_id", "Projeto não encontrado"), ("task_id", "Tarefa não encontrada")):
        value = request.path_params.get(key, "")
        if not value.isdecimal():
            continue
        task = db.get(Task, int(value)) if key == "task_id" else None
        project_id = int(value) if key == "project_id" else task.project_id if task else None
        project = db.get(Project, project_id) if project_id is not None else None
        if project and project.workspace_id == workspace.id:
            if not sees_project(db, project.id, user.id):
                raise HTTPException(404, missing)
            db.info["project_id"] = project.id
    return workspace


def _existing(db: Session, workspace_id: int) -> Workspace:
    workspace = db.get(Workspace, workspace_id)
    if not workspace:
        raise HTTPException(404, "Área não encontrada")
    return workspace


@router.get("", response_model=list[WorkspaceOut])
def my_workspaces(user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    query = select(Workspace).where(Workspace.id.in_(areas_of(user.id)), Workspace.archived.is_not(True)) \
        .order_by(Workspace.name)
    return db.scalars(query).all()


@router.get("/all", response_model=list[WorkspaceOut])
def all_workspaces(user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    """A lista da tela de areas: o administrador ve todas; os demais, as suas."""
    if not any(access.can_somewhere(db, user, key) for key in ("areas.criar", "area.participantes", "area.configurar")):
        raise HTTPException(403, "Você não pode cuidar de áreas")
    query = select(Workspace).order_by(Workspace.name)
    if not user.is_admin:
        query = query.where(Workspace.id.in_(areas_of(user.id)))
    return db.scalars(query).all()


@router.post("", response_model=WorkspaceOut, status_code=201)
def new_workspace(data: NewWorkspace, user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "areas.criar")
    workspace = create_workspace(db, data.name, user, color=data.color, description=data.description or None,
                                 symbol=data.symbol or None)
    for person in db.scalars(select(User).where(User.id.in_(data.member_ids), User.id != user.id, User.active)):
        _include(db, user, workspace, person)
    db.commit()
    return workspace


@router.get("/{workspace_id}/members", response_model=list[MemberOut])
def members(workspace: Workspace = Depends(member_workspace), db: Session = Depends(get_db)):
    query = select(User).where(people_of(db, workspace.id)).order_by(User.name)
    invited = set(db.scalars(select(Membership.user_id).where(Membership.workspace_id == workspace.id)))
    groups = groups_in(db, workspace.id)
    return [MemberOut.model_validate(person).model_copy(update={"invited": person.id in invited, "via_groups": groups.get(person.id, [])})
            for person in db.scalars(query)]


def _include(db: Session, actor: User, workspace: Workspace, user: User) -> None:
    db.add(Membership(workspace_id=workspace.id, user_id=user.id))
    security.audit(db, actor, "pessoa_incluida_na_area", user.email, workspace_id=workspace.id,
                   undo={"type": "member", "user_id": user.id, "added": True})


def _manageable(workspace_id: int, user: User, db: Session, key: str = "area.participantes",
                archived: bool = False) -> Workspace:
    """Fora da area so o administrador mexe nela; os demais nem sabem se ela existe."""
    workspace = db.get(Workspace, workspace_id)
    if not workspace or not (user.is_admin or takes_part(db, workspace_id, user.id)):
        raise HTTPException(404, "Área não encontrada")
    access.require(db, user, key, workspace.id)
    if workspace.archived and not archived:
        raise HTTPException(409, "A área está arquivada. Restaure antes de mudar.")
    return workspace


@router.post("/{workspace_id}/members", status_code=204)
def add_member(workspace_id: int, data: NewMember, actor: User = Depends(security.current_user),
               db: Session = Depends(get_db)):
    workspace = _manageable(workspace_id, actor, db)
    user = db.get(User, data.user_id)
    if not user:
        raise HTTPException(404, "Pessoa não encontrada")
    if not db.get(Membership, (workspace.id, user.id)):
        _include(db, actor, workspace, user)
        db.commit()


@router.delete("/{workspace_id}/members/{user_id}", status_code=204)
def remove_member(workspace_id: int, user_id: int, actor: User = Depends(security.current_user),
                  db: Session = Depends(get_db)):
    workspace = _manageable(workspace_id, actor, db)
    membership = db.get(Membership, (workspace.id, user_id))
    if membership:
        user = db.get(User, user_id)
        db.delete(membership)
        security.audit(db, actor, "pessoa_removida_da_area", user.email, workspace_id=workspace.id,
                       undo={"type": "member", "user_id": user.id, "added": False})
        db.commit()


@router.patch("/{workspace_id}", response_model=WorkspaceOut)
def change(workspace_id: int, data: WorkspacePatch, actor: User = Depends(security.current_user),
           db: Session = Depends(get_db)):
    workspace = _manageable(workspace_id, actor, db, "area.configurar")
    labels = {"name": "nome", "description": "descrição", "color": "cor", "symbol": "ícone"}
    changed = []
    sent = data.model_dump(exclude_unset=True)
    public = sent.pop("public", None)
    if public is not None and public != bool(workspace.public):
        workspace.public = public
        changed.append("tornou a área pública" if public else "tornou a área privada")
    for field, value in sent.items():
        value = value or None
        if (field == "name" and not value) or value == getattr(workspace, field):
            continue
        if field == "name":
            _free_name(db, value)
            changed.append(f'nome: "{workspace.name}" para "{value}"')
        else:
            changed.append(labels[field])
        setattr(workspace, field, value)
    # Escolher um icone pronto tira a imagem enviada
    old_image = workspace.icon if "ícone" in changed and workspace.symbol else None
    if old_image:
        workspace.icon = None
    if changed:
        security.audit(db, actor, "area_alterada", workspace.name, workspace_id=workspace.id, detail="; ".join(changed))
        db.commit()
    if old_image:
        (database.DATA_DIR / "areas" / old_image).unlink(missing_ok=True)
    return workspace


def _set_archived(workspace_id: int, value: bool, actor: User, db: Session) -> None:
    workspace = _manageable(workspace_id, actor, db, "area.configurar", archived=True)
    if bool(workspace.archived) != value:
        workspace.archived = value
        security.audit(db, actor, "area_arquivada" if value else "area_restaurada", workspace.name,
                       workspace_id=workspace.id)
        db.commit()


@router.post("/{workspace_id}/archive", status_code=204)
def archive(workspace_id: int, actor: User = Depends(security.current_user), db: Session = Depends(get_db)):
    _set_archived(workspace_id, True, actor, db)


@router.post("/{workspace_id}/restore", status_code=204)
def restore(workspace_id: int, actor: User = Depends(security.current_user), db: Session = Depends(get_db)):
    _set_archived(workspace_id, False, actor, db)


def _save_icon(db: Session, actor: User, workspace: Workspace, name: str | None) -> Workspace:
    old, workspace.icon = workspace.icon, name
    security.audit(db, actor, "area_alterada", workspace.name, workspace_id=workspace.id,
                   detail="trocou o ícone" if name else "removeu o ícone")
    db.commit()
    if old:
        (database.DATA_DIR / "areas" / old).unlink(missing_ok=True)
    return workspace


@router.post("/{workspace_id}/icon", response_model=WorkspaceOut)
def upload_icon(workspace_id: int, file: UploadFile, x_taskhoster: str | None = Header(default=None),
                actor: User = Depends(security.current_user), db: Session = Depends(get_db)):
    if x_taskhoster is None:
        raise HTTPException(400, "Envio recusado")
    workspace = _manageable(workspace_id, actor, db, "area.configurar")
    content = file.file.read(MAX_BYTES + 1)
    if len(content) > MAX_BYTES:
        raise HTTPException(413, "A imagem passa de 5 MB")
    extension = next((ext for start, ext in SIGNATURES.items() if content.startswith(start)), None)
    if extension not in ("png", "jpg"):
        raise HTTPException(400, "Envie uma imagem PNG ou JPG")
    folder = database.DATA_DIR / "areas"
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex}.{extension}"
    (folder / name).write_bytes(content)
    workspace.symbol = None
    return _save_icon(db, actor, workspace, name)


@router.delete("/{workspace_id}/icon", response_model=WorkspaceOut)
def remove_icon(workspace_id: int, actor: User = Depends(security.current_user), db: Session = Depends(get_db)):
    workspace = _manageable(workspace_id, actor, db, "area.configurar")
    return _save_icon(db, actor, workspace, None) if workspace.icon else workspace


@router.get("/{workspace_id}/icon")
def icon(workspace_id: int, user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    workspace = db.get(Workspace, workspace_id)
    if not workspace or not workspace.icon or not (user.is_admin or takes_part(db, workspace_id, user.id)):
        raise HTTPException(404, "Imagem não encontrada")
    path = database.DATA_DIR / "areas" / workspace.icon
    if not path.is_file():
        raise HTTPException(404, "Imagem não encontrada")
    return FileResponse(path, media_type=MEDIA[path.suffix[1:]], headers={"X-Content-Type-Options": "nosniff"})
