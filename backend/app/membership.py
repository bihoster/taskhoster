"""Quem participa de uma area. Numa area publica, todo usuario ativo vale como participante; a lista de convidados
continua guardada para quando ela voltar a ser privada."""

from sqlalchemy import or_, select, true
from sqlalchemy.orm import Session

from app.models import Membership, User, Workspace


def areas_of(user_id: int):
    """As areas da pessoa, para usar em `Workspace.id.in_(...)`."""
    invited = select(Membership.workspace_id).where(Membership.user_id == user_id)
    return select(Workspace.id).where(or_(Workspace.public.is_(True), Workspace.id.in_(invited)))


def takes_part(db: Session, workspace_id: int, user_id: int) -> bool:
    if db.get(Membership, (workspace_id, user_id)):
        return True
    workspace = db.get(Workspace, workspace_id)
    return bool(workspace and workspace.public)


def people_of(db: Session, workspace_id: int):
    """Condicao sobre User: quem participa desta area."""
    workspace = db.get(Workspace, workspace_id)
    if workspace and workspace.public:
        return User.active
    return User.id.in_(select(Membership.user_id).where(Membership.workspace_id == workspace_id))


def sees_everyone(db: Session, user_id: int) -> bool:
    """Se alguma area da pessoa e publica, ela divide area com todo mundo."""
    found = db.scalar(select(true()).select_from(Workspace)
                      .where(Workspace.public.is_(True), Workspace.archived.is_not(True)).limit(1))
    return bool(found)
