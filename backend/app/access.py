"""Catalogo de permissoes e a conta de quem pode o que.

Participar de uma area libera VER o que ha nela; as permissoes liberam FAZER. O administrador da plataforma pode tudo,
menos ver o conteudo de uma area de que nao participa.
"""

from fastapi import HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.membership import custom_keys, level_of
from app.models import Grant, Group, GroupMember, Project, User

# chave: (nome na tela, descricao)
AREA_KEYS = {
    "tarefa.criar": ("Criar tarefas", "Criar tarefas novas no projeto"),
    "tarefa.editar": ("Editar tarefas", "Mudar título, situação, responsável, prazo e prioridade"),
    "tarefa.comentar": ("Comentar", "Escrever comentários e mencionar pessoas"),
    "tarefa.anexar": ("Anexar arquivos", "Enviar anexos para as tarefas"),
    "quadro.criar": ("Criar projetos", "Criar projetos novos nesta área"),
    "projeto.criar": ("Organizar o projeto", "Renomear e arquivar o projeto; cuidar de colunas, raias, automações e sprints"),
    "area.permissoes": ("Administrar permissões da área", "Dar e tirar permissões e cuidar dos grupos só desta área, até o que a própria pessoa tem"),
    "area.participantes": ("Gerenciar participantes", "Incluir e remover pessoas da área"),
    "area.configurar": ("Configurar a área", "Mudar nome, descrição, cor e ícone, e arquivar"),
    "relatorios.equipe": ("Ver a equipe", "Ver as tarefas de todos da área no Início e nos relatórios, inclusive as sem responsável"),
    "auditoria.ver": ("Ver a auditoria da área", "Consultar quem fez o quê nesta área"),
    "auditoria.reverter": ("Reverter ações", "Desfazer mudanças pela auditoria"),
}
SYSTEM_KEYS = {
    "sistema.administrar": ("Administrar o sistema", "Mudar o nome, as cores, o logo e o favicon"),
    "usuarios.gerenciar": ("Gerenciar usuários", "Criar, desativar e reativar usuários"),
    "areas.criar": ("Criar áreas de trabalho", "Criar áreas novas"),
    "auditoria.ver-tudo": ("Ver toda a auditoria", "Todos os registros, sem o conteúdo das áreas alheias"),
    "auditoria.painel": ("Editar os analíticos", "Mudar o painel, que é o mesmo para todos"),
    "permissoes.editar": ("Editar permissões", "Dar e tirar permissões que a própria pessoa tem, e cuidar dos grupos"),
}
CATALOG = AREA_KEYS | SYSTEM_KEYS
# O que todo participante ja fazia antes de existirem permissoes
DEFAULT_KEYS = ("tarefa.criar", "tarefa.editar", "tarefa.comentar", "tarefa.anexar", "quadro.criar", "projeto.criar", "auditoria.ver")
DEFAULT_GROUP = "Todos os usuários"

# Nos quadros com acesso proprio, o nivel da pessoa substitui estas permissoes da area
LEVELS = {0: "Sem acesso", 1: "Leitor", 2: "Colaborador", 3: "Editor", 4: "Gestor"}
_COLLABORATOR = {"tarefa.comentar", "tarefa.anexar"}
_EDITOR = _COLLABORATOR | {"tarefa.criar", "tarefa.editar"}
LEVEL_KEYS = {0: set(), 1: set(), 2: _COLLABORATOR, 3: _EDITOR, 4: _EDITOR | {"projeto.criar"}}
BOARD_KEYS = LEVEL_KEYS[4]


def seed(db: Session) -> None:
    """Cria o grupo padrao uma vez. Se o administrador tirar permissoes dele, elas nao voltam."""
    if db.scalar(select(Group).where(Group.is_default)):
        return
    group = Group(name=DEFAULT_GROUP, is_default=True)
    db.add(group)
    db.flush()
    db.add_all(Grant(subject_type="group", subject_id=group.id, key=key) for key in DEFAULT_KEYS)
    db.commit()


def grants_of(db: Session, user: User) -> list[Grant]:
    """O que foi dado a pessoa e aos grupos dela, incluindo o grupo padrao."""
    groups = select(Group.id).outerjoin(GroupMember, GroupMember.group_id == Group.id).where(
        or_(Group.is_default, GroupMember.user_id == user.id))
    return list(db.scalars(select(Grant).where(or_(
        (Grant.subject_type == "user") & (Grant.subject_id == user.id),
        (Grant.subject_type == "group") & Grant.subject_id.in_(groups)))))


def keys_for(db: Session, user: User, workspace_id: int | None = None, project_id: int | None = None) -> set[str]:
    """Sem area: so o que vale no sistema todo. Com area: isso mais o que foi dado nela. Quando a pessoa tem um nivel no quadro
    (o pedido diz qual, ver member_workspace), ele substitui as permissoes de quadro."""
    if user.is_admin:
        return set(CATALOG)
    keys = {g.key for g in grants_of(db, user) if g.workspace_id in (None, workspace_id)}
    project_id = project_id or db.info.get("project_id")
    project = db.get(Project, project_id) if project_id and workspace_id else None
    level = level_of(db, project, user.id) if project and project.workspace_id == workspace_id else None
    if level is not None:
        keys = (keys - BOARD_KEYS) | LEVEL_KEYS[level] | (custom_keys(db, project.id, user.id) & BOARD_KEYS)
    return keys


def can(db: Session, user: User, key: str, workspace_id: int | None = None) -> bool:
    return key in keys_for(db, user, workspace_id)


def can_somewhere(db: Session, user: User, key: str) -> bool:
    return user.is_admin or any(g.key == key for g in grants_of(db, user))


def require(db: Session, user: User, key: str, workspace_id: int | None = None) -> None:
    if not can(db, user, key, workspace_id):
        raise HTTPException(403, f"Você não tem a permissão “{CATALOG[key][0]}”")
