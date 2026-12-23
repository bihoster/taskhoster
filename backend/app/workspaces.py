"""Areas de trabalho. Criar areas e mexer em quem participa pede permissao; cada pessoa enxerga so as suas."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import access, security
from app.db import get_db
from app.models import Membership, User, Workspace
from app.schemas import NewMember, NewWorkspace, UserOut, WorkspaceOut

router = APIRouter(prefix="/api/workspaces")


def create_workspace(db: Session, name: str, creator: User) -> Workspace:
    if db.scalar(select(Workspace).where(Workspace.name == name)):
        raise HTTPException(409, "Já existe uma área com este nome")
    workspace = Workspace(name=name)
    db.add(workspace)
    db.flush()
    db.add(Membership(workspace_id=workspace.id, user_id=creator.id))
    security.audit(db, creator, "area_criada", name, workspace_id=workspace.id)
    return workspace


def member_workspace(workspace_id: int, user: User = Depends(security.current_user),
                     db: Session = Depends(get_db)) -> Workspace:
    """Toda rota que mexe no conteudo de uma area passa por aqui. Quem nao participa recebe o mesmo 404 de uma
    area que nao existe, inclusive o administrador, que precisa se incluir (e isso fica registrado)."""
    workspace = db.get(Workspace, workspace_id)
    if not workspace or not db.get(Membership, (workspace_id, user.id)):
        raise HTTPException(404, "Área não encontrada")
    return workspace


def _existing(db: Session, workspace_id: int) -> Workspace:
    workspace = db.get(Workspace, workspace_id)
    if not workspace:
        raise HTTPException(404, "Área não encontrada")
    return workspace


@router.get("", response_model=list[WorkspaceOut])
def my_workspaces(user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    query = select(Workspace).join(Membership).where(Membership.user_id == user.id).order_by(Workspace.name)
    return db.scalars(query).all()


@router.get("/all", response_model=list[WorkspaceOut])
def all_workspaces(user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    """A lista da tela de areas: o administrador ve todas; os demais, as suas."""
    if not any(access.can_somewhere(db, user, key) for key in ("areas.criar", "area.participantes")):
        raise HTTPException(403, "Você não pode cuidar de áreas")
    query = select(Workspace).order_by(Workspace.name)
    if not user.is_admin:
        query = query.join(Membership).where(Membership.user_id == user.id)
    return db.scalars(query).all()


@router.post("", response_model=WorkspaceOut, status_code=201)
def new_workspace(data: NewWorkspace, user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "areas.criar")
    workspace = create_workspace(db, data.name, user)
    db.commit()
    return workspace


@router.get("/{workspace_id}/members", response_model=list[UserOut])
def members(workspace: Workspace = Depends(member_workspace), db: Session = Depends(get_db)):
    query = select(User).join(Membership).where(Membership.workspace_id == workspace.id).order_by(User.name)
    return db.scalars(query).all()


def _manageable(workspace_id: int, user: User, db: Session) -> Workspace:
    """Fora da area so o administrador mexe em quem participa; os demais nem sabem se ela existe."""
    workspace = db.get(Workspace, workspace_id)
    if not workspace or not (user.is_admin or db.get(Membership, (workspace_id, user.id))):
        raise HTTPException(404, "Área não encontrada")
    access.require(db, user, "area.participantes", workspace.id)
    return workspace


@router.post("/{workspace_id}/members", status_code=204)
def add_member(workspace_id: int, data: NewMember, actor: User = Depends(security.current_user),
               db: Session = Depends(get_db)):
    workspace = _manageable(workspace_id, actor, db)
    user = db.get(User, data.user_id)
    if not user:
        raise HTTPException(404, "Pessoa não encontrada")
    if not db.get(Membership, (workspace.id, user.id)):
        db.add(Membership(workspace_id=workspace.id, user_id=user.id))
        security.audit(db, actor, "pessoa_incluida_na_area", user.email, workspace_id=workspace.id,
                       undo={"type": "member", "user_id": user.id, "added": True})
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
