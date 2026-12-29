"""Quem participa de uma area: quem foi convidado, quem esta num grupo que entra nela, ou todo usuario ativo se ela for
publica. O convite direto e o do grupo sao guardados separados: sair do grupo tira so o que veio dele."""

from sqlalchemy import or_, select, true
from sqlalchemy.orm import Session

from app.models import Group, GroupArea, GroupMember, Membership, Project, ProjectAccess, User, Workspace


def _by_group(user_id: int):
    return select(GroupArea.workspace_id).join(GroupMember, GroupMember.group_id == GroupArea.group_id) \
        .where(GroupMember.user_id == user_id)


def areas_of(user_id: int):
    """As areas da pessoa, para usar em `Workspace.id.in_(...)`."""
    invited = select(Membership.workspace_id).where(Membership.user_id == user_id)
    return select(Workspace.id).where(or_(Workspace.public.is_(True), Workspace.id.in_(invited),
                                          Workspace.id.in_(_by_group(user_id))))


def takes_part(db: Session, workspace_id: int, user_id: int) -> bool:
    return db.scalar(areas_of(user_id).where(Workspace.id == workspace_id)) is not None


def people_of(db: Session, workspace_id: int):
    """Condicao sobre User: quem participa desta area."""
    workspace = db.get(Workspace, workspace_id)
    if workspace and workspace.public:
        return User.active
    invited = select(Membership.user_id).where(Membership.workspace_id == workspace_id)
    grouped = select(GroupMember.user_id).join(GroupArea, GroupArea.group_id == GroupMember.group_id) \
        .where(GroupArea.workspace_id == workspace_id)
    return or_(User.id.in_(invited), User.id.in_(grouped))


def groups_in(db: Session, workspace_id: int) -> dict[int, list[str]]:
    """Por pessoa, os nomes dos grupos que a colocam nesta area."""
    found: dict[int, list[str]] = {}
    query = select(GroupMember.user_id, Group.name).join(GroupArea, GroupArea.group_id == GroupMember.group_id) \
        .join(Group, Group.id == GroupMember.group_id).where(GroupArea.workspace_id == workspace_id).order_by(Group.name)
    for user_id, name in db.execute(query):
        found.setdefault(user_id, []).append(name)
    return found


def open_projects(user_id: int, with_deleted: bool = False):
    """Os quadros que a pessoa ve, entre os das areas dela: os que o restante da area ve e os em que ela foi incluida.
    Nao confere a area; quem usa ja filtra por `areas_of`."""
    groups = select(GroupMember.group_id).where(GroupMember.user_id == user_id)
    listed = select(ProjectAccess.project_id).where(or_(
        (ProjectAccess.subject_type == "user") & (ProjectAccess.subject_id == user_id),
        (ProjectAccess.subject_type == "group") & ProjectAccess.subject_id.in_(groups)))
    found = select(Project.id).where(or_(Project.base_level.is_(None), Project.base_level > 0, Project.id.in_(listed)))
    # O quadro apagado nao aparece em lugar nenhum; so a auditoria ainda precisa saber quem o via
    return found if with_deleted else found.where(Project.deleted.is_not(True))


def level_of(db: Session, project: Project, user_id: int) -> int | None:
    """O nivel proprio da pessoa no quadro: o maior entre o dela, o dos grupos e o do restante da area. Vazio quando o
    quadro segue a area e ninguem deu um nivel a ela: valem as permissoes da area."""
    groups = select(GroupMember.group_id).where(GroupMember.user_id == user_id)
    levels = list(db.scalars(select(ProjectAccess.level).where(ProjectAccess.project_id == project.id, or_(
        (ProjectAccess.subject_type == "user") & (ProjectAccess.subject_id == user_id),
        (ProjectAccess.subject_type == "group") & ProjectAccess.subject_id.in_(groups)))))
    if project.base_level is not None:
        levels.append(project.base_level)
    return max(levels, default=None)


def custom_keys(db: Session, project_id: int, user_id: int) -> set[str]:
    """Os itens dados a dedo neste quadro, a pessoa ou aos grupos dela."""
    groups = select(GroupMember.group_id).where(GroupMember.user_id == user_id)
    found = db.scalars(select(ProjectAccess.keys).where(ProjectAccess.project_id == project_id, ProjectAccess.keys.is_not(None), or_(
        (ProjectAccess.subject_type == "user") & (ProjectAccess.subject_id == user_id),
        (ProjectAccess.subject_type == "group") & ProjectAccess.subject_id.in_(groups))))
    return {key for keys in found for key in keys.split(",") if key}


def sees_project(db: Session, project_id: int, user_id: int) -> bool:
    return db.scalar(open_projects(user_id).where(Project.id == project_id)) is not None


def sees_everyone(db: Session, user_id: int) -> bool:
    """Se alguma area da pessoa e publica, ela divide area com todo mundo."""
    found = db.scalar(select(true()).select_from(Workspace)
                      .where(Workspace.public.is_(True), Workspace.archived.is_not(True)).limit(1))
    return bool(found)
