"""Quem participa de uma area: quem foi convidado, quem esta num grupo que entra nela, ou todo usuario ativo se ela for
publica. O convite direto e o do grupo sao guardados separados: sair do grupo tira so o que veio dele."""

from sqlalchemy import or_, select, true
from sqlalchemy.orm import Session

from app.models import (Folder, FolderAccess, Group, GroupArea, GroupMember, Membership, Project, ProjectAccess,
                        User, Workspace)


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


def _mine(model, user_id: int):
    """Condicao sobre ProjectAccess ou FolderAccess: a linha e da pessoa ou de um grupo dela."""
    groups = select(GroupMember.group_id).where(GroupMember.user_id == user_id)
    return or_((model.subject_type == "user") & (model.subject_id == user_id),
               (model.subject_type == "group") & model.subject_id.in_(groups))


def open_folders(user_id: int):
    """As pastas que a pessoa abre: as que o restante da area ve e as em que ela foi incluida."""
    listed = select(FolderAccess.folder_id).where(_mine(FolderAccess, user_id))
    return select(Folder.id).where(or_(Folder.base_level.is_(None), Folder.base_level > 0, Folder.id.in_(listed)))


def open_projects(user_id: int, with_deleted: bool = False):
    """Os quadros que a pessoa ve, entre os das areas dela. O quadro sem acesso proprio segue a pasta; com acesso
    proprio, valem so o restante da area e a lista dele. Nao confere a area; quem usa ja filtra por `areas_of`."""
    listed = select(ProjectAccess.project_id).where(_mine(ProjectAccess, user_id))
    follows = Project.base_level.is_(None) & or_(Project.folder_id.is_(None), Project.folder_id.in_(open_folders(user_id)))
    found = select(Project.id).where(or_(follows, Project.base_level > 0, Project.id.in_(listed)))
    # O quadro apagado nao aparece em lugar nenhum; so a auditoria ainda precisa saber quem o via
    return found if with_deleted else found.where(Project.deleted.is_not(True))


def inherited(db: Session, project: Project) -> Folder | None:
    """A pasta cujo acesso vale para este quadro."""
    return db.get(Folder, project.folder_id) if project.base_level is None and project.folder_id else None


def base_of(db: Session, project: Project) -> int | None:
    """O nivel do restante da area neste quadro, ja contando a pasta."""
    folder = inherited(db, project)
    return folder.base_level if folder else project.base_level


def _rows(db: Session, column: str, project: Project, user_id: int) -> list:
    found = list(db.scalars(select(getattr(ProjectAccess, column)).where(
        ProjectAccess.project_id == project.id, _mine(ProjectAccess, user_id))))
    folder = inherited(db, project)
    if folder:
        found += db.scalars(select(getattr(FolderAccess, column)).where(
            FolderAccess.folder_id == folder.id, _mine(FolderAccess, user_id)))
    return found


def level_of(db: Session, project: Project, user_id: int) -> int | None:
    """O nivel proprio da pessoa no quadro: o maior entre o dela, o dos grupos e o do restante da area, somando o que
    vem da pasta quando o quadro a segue. Vazio: valem as permissoes da area."""
    levels = _rows(db, "level", project, user_id)
    base = base_of(db, project)
    if base is not None:
        levels.append(base)
    return max(levels, default=None)


def folder_level(db: Session, folder: Folder, user_id: int) -> int | None:
    levels = list(db.scalars(select(FolderAccess.level).where(FolderAccess.folder_id == folder.id,
                                                              _mine(FolderAccess, user_id))))
    if folder.base_level is not None:
        levels.append(folder.base_level)
    return max(levels, default=None)


def custom_keys(db: Session, project_id: int, user_id: int) -> set[str]:
    """Os itens dados a dedo neste quadro ou na pasta que ele segue."""
    project = db.get(Project, project_id)
    return {key for keys in _rows(db, "keys", project, user_id) if keys for key in keys.split(",") if key}


def sees_project(db: Session, project_id: int, user_id: int) -> bool:
    return db.scalar(open_projects(user_id).where(Project.id == project_id)) is not None


def sees_everyone(db: Session, user_id: int) -> bool:
    """Se alguma area da pessoa e publica, ela divide area com todo mundo."""
    found = db.scalar(select(true()).select_from(Workspace)
                      .where(Workspace.public.is_(True), Workspace.archived.is_not(True)).limit(1))
    return bool(found)
