from datetime import date, datetime, timezone

from sqlalchemy import ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app import bihoster
from app.db import Base


def now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(Base):
    __tablename__ = "users"

    @property
    def google(self) -> bool:
        return bool(self.google_linked)

    @property
    def portal(self) -> str | None:
        return bihoster.portal()

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(100))
    is_admin: Mapped[bool] = mapped_column(default=False)
    # Vazio: criada por alguem em Gerenciar usuarios. 'self' ou 'google': entrou por conta propria
    registered_via: Mapped[str | None] = mapped_column(String(10))
    google_linked: Mapped[bool | None] = mapped_column(default=False)
    # Foto da conta no BIHoster, atualizada a cada entrada
    picture_url: Mapped[str | None] = mapped_column(String(500))
    active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(default=now)


class LoginSession(Base):
    """O cookie guarda um valor aleatorio; aqui fica so o hash dele."""

    __tablename__ = "sessions"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    expires_at: Mapped[datetime]


class AuditLog(Base):
    __tablename__ = "audit_log"

    id: Mapped[int] = mapped_column(primary_key=True)
    at: Mapped[datetime] = mapped_column(default=now)
    actor_id: Mapped[int | None]
    workspace_id: Mapped[int | None]
    task_id: Mapped[int | None]
    # Quadro da acao, para esconder o registro de quem nao ve um quadro restrito
    project_id: Mapped[int | None]
    detail: Mapped[str | None] = mapped_column(Text)
    # Como desfazer (JSON) e, numa reversao, qual registro ela desfez
    undo: Mapped[str | None] = mapped_column(Text)
    reverts_id: Mapped[int | None]
    # Copia do e-mail no momento da acao, para o registro continuar legivel se a conta mudar
    actor_email: Mapped[str] = mapped_column(String(254))
    action: Mapped[str] = mapped_column(String(60))
    target: Mapped[str] = mapped_column(String(254), default="")


class Workspace(Base):
    """Area de trabalho de uma equipe. Projetos e tarefas vao pertencer sempre a uma area."""

    __tablename__ = "workspaces"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80), unique=True)
    description: Mapped[str | None] = mapped_column(String(300))
    color: Mapped[str | None] = mapped_column(String(7))
    icon: Mapped[str | None] = mapped_column(String(60))
    # Icone pronto, pelo nome; a imagem enviada vale no lugar dele
    symbol: Mapped[str | None] = mapped_column(String(30))
    # Arquivada some para todos, mas nada e apagado
    archived: Mapped[bool | None] = mapped_column(default=False)
    # Publica: todo usuario do task participa. Vazio e privada
    public: Mapped[bool | None] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(default=now)

    @property
    def icon_url(self) -> str | None:
        return f"/api/workspaces/{self.id}/icon?v={self.icon[:8]}" if self.icon else None


class Membership(Base):
    __tablename__ = "memberships"

    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)


class Folder(Base):
    """Agrupa projetos de uma area e da o acesso a todos de uma vez."""

    __tablename__ = "folders"

    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id"))
    name: Mapped[str] = mapped_column(String(60))
    # Nivel do restante da area na pasta (0 sem acesso a 3 editor). Vazio: valem as permissoes da area
    base_level: Mapped[int | None]
    # Apagada so some da tela: os quadros apagados dela continuam protegidos pelo mesmo acesso
    deleted: Mapped[bool | None] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(default=now)


class FolderAccess(Base):
    """Nivel proprio de uma pessoa ou grupo numa pasta."""

    __tablename__ = "folder_access"

    folder_id: Mapped[int] = mapped_column(ForeignKey("folders.id"), primary_key=True)
    subject_type: Mapped[str] = mapped_column(String(10), primary_key=True)
    subject_id: Mapped[int] = mapped_column(primary_key=True)
    level: Mapped[int] = mapped_column(default=3)
    keys: Mapped[str | None] = mapped_column(String(200))


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[int] = mapped_column(primary_key=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id"))
    name: Mapped[str] = mapped_column(String(80))
    description: Mapped[str | None] = mapped_column(Text)
    # planejado, andamento, manutencao, pausado ou encerrado. Vazio vale planejado
    situation: Mapped[str | None] = mapped_column(String(12))
    # Quem criou: manda no quadro junto com os responsaveis
    owner_id: Mapped[int | None]
    # Vazio: fora de pasta
    folder_id: Mapped[int | None] = mapped_column(ForeignKey("folders.id"))
    # Nivel do restante da area neste quadro (0 sem acesso a 3 editor). Vazio: segue a pasta, ou a area
    base_level: Mapped[int | None]
    # Projeto arquivado some das telas, sem apagar nada
    archived: Mapped[bool | None] = mapped_column(default=False)
    # Apagado some de tudo e nao volta. As linhas ficam, para o banco nao dar o mesmo numero a outro quadro e a auditoria
    # antiga passar a apontar para ele
    deleted: Mapped[bool | None] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(default=now)


class ProjectResponsible(Base):
    """Quem cuida de um projeto. Sem ninguem, o projeto esta livre."""

    __tablename__ = "project_responsibles"

    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    since: Mapped[datetime] = mapped_column(default=now)


class TimeEntry(Base):
    """Um periodo em que a tarefa esteve em andamento com uma pessoa, ou uma correcao a mao."""

    __tablename__ = "time_entries"

    id: Mapped[int] = mapped_column(primary_key=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    started_at: Mapped[datetime]
    ended_at: Mapped[datetime | None]
    # Tempo contado, gravado ao parar: mudar o expediente depois nao mexe no que passou
    seconds: Mapped[int | None]
    manual: Mapped[bool] = mapped_column(default=False)
    reason: Mapped[str | None] = mapped_column(String(200))


class WorkTime(Base):
    """Expediente em que o tempo conta e o que fazer com duas tarefas da mesma pessoa. Uma linha so."""

    __tablename__ = "work_time"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Dias da semana, 0 e segunda
    days: Mapped[str] = mapped_column(String(20), default="0,1,2,3,4")
    start: Mapped[str] = mapped_column(String(5), default="08:00")
    end: Mapped[str] = mapped_column(String(5), default="18:00")
    lunch_start: Mapped[str] = mapped_column(String(5), default="12:00")
    lunch_end: Mapped[str] = mapped_column(String(5), default="13:00")
    # split divide o tempo, single conta so a ultima iniciada, full conta inteiro em cada uma
    overlap: Mapped[str] = mapped_column(String(10), default="split")


class ProjectAccess(Base):
    """Nivel proprio de uma pessoa ou grupo num quadro que nao segue a area."""

    __tablename__ = "project_access"

    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"), primary_key=True)
    subject_type: Mapped[str] = mapped_column(String(10), primary_key=True)
    subject_id: Mapped[int] = mapped_column(primary_key=True)
    # 1 leitor, 2 colaborador, 3 editor, 4 gestor
    level: Mapped[int] = mapped_column(default=3)
    # Personalizar: os itens marcados, separados por virgula. A entrada fica no nivel 1 (ver) e soma estes itens
    keys: Mapped[str | None] = mapped_column(String(200))


class BoardColumn(Base):
    __tablename__ = "columns"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))
    name: Mapped[str] = mapped_column(String(60))
    position: Mapped[int]
    # Excluida some do quadro, mas a linha fica: o historico aponta para ela e o numero nao e reaproveitado
    removed: Mapped[bool | None] = mapped_column(default=False)
    # Se o tempo conta nesta coluna. Vazio: conta na que se chama "Em andamento"
    timed: Mapped[bool | None]


class Lane(Base):
    """Raia: faixa horizontal do quadro, que atravessa todas as colunas."""

    __tablename__ = "lanes"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))
    name: Mapped[str] = mapped_column(String(60))
    position: Mapped[int]
    # Excluida some do quadro, mas a linha fica: o historico aponta para ela e o numero nao e reaproveitado
    removed: Mapped[bool | None] = mapped_column(default=False)


class Task(Base):
    __tablename__ = "tasks"
    # O numero de uma tarefa nunca e reaproveitado
    __table_args__ = {"sqlite_autoincrement": True}

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))
    column_id: Mapped[int] = mapped_column(ForeignKey("columns.id"))
    lane_id: Mapped[int | None] = mapped_column(ForeignKey("lanes.id"))
    title: Mapped[str] = mapped_column(String(200))
    # Ordem dentro da coluna e da raia
    position: Mapped[int | None]
    kind: Mapped[str] = mapped_column(String(10), default="Tarefa")
    cover: Mapped[str | None] = mapped_column(String(7))
    done: Mapped[bool] = mapped_column(default=False)
    archived: Mapped[bool] = mapped_column(default=False)
    description: Mapped[str] = mapped_column(Text, default="")
    # Quando foi concluida pela ultima vez, para os relatorios
    done_at: Mapped[datetime | None]
    # diaria, semanal, quinzenal ou mensal; ao concluir, nasce a proxima
    recurrence: Mapped[str | None] = mapped_column(String(10))
    # Esforco estimado e o sprint em que entrou
    points: Mapped[int | None]
    sprint_id: Mapped[int | None] = mapped_column(ForeignKey("sprints.id"))
    # Preenchido so nas subtarefas
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("tasks.id"))
    # Quando o trabalho comeca, para a linha do tempo
    start: Mapped[date | None]
    due: Mapped[date | None]
    priority: Mapped[str] = mapped_column(String(10), default="Média")
    # Quem pediu a tarefa; texto livre porque pode ser alguem sem conta
    requester: Mapped[str | None] = mapped_column(String(80))
    created_at: Mapped[datetime] = mapped_column(default=now)
    # Responsaveis, na ordem em que entraram
    people: Mapped[list["TaskAssignee"]] = relationship(order_by="TaskAssignee.id", cascade="all, delete-orphan",
                                                        lazy="selectin")

    @property
    def assignee_ids(self) -> list[int]:
        return [p.user_id for p in self.people]

    @assignee_ids.setter
    def assignee_ids(self, ids: list[int]) -> None:
        current = {p.user_id: p for p in self.people}
        self.people = [current.get(i) or TaskAssignee(user_id=i) for i in dict.fromkeys(ids)]

    @property
    def paused_ids(self) -> list[int]:
        return [p.user_id for p in self.people if p.paused]


class TaskAssignee(Base):
    __tablename__ = "task_assignees"
    __table_args__ = (UniqueConstraint("task_id", "user_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    # Cada um pausa o proprio tempo sem parar o dos outros
    paused: Mapped[bool | None] = mapped_column(default=False)


class TaskLink(Base):
    """`task_id` so pode andar depois que `other_id` terminar."""

    __tablename__ = "task_links"

    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id"), primary_key=True)
    other_id: Mapped[int] = mapped_column(ForeignKey("tasks.id"), primary_key=True)


class Label(Base):
    """Etiqueta colorida, de um projeto."""

    __tablename__ = "labels"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))
    name: Mapped[str] = mapped_column(String(40))
    color: Mapped[str] = mapped_column(String(7))
    removed: Mapped[bool] = mapped_column(default=False)


class TaskLabel(Base):
    __tablename__ = "task_labels"

    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id"), primary_key=True)
    label_id: Mapped[int] = mapped_column(ForeignKey("labels.id"), primary_key=True)


class Checklist(Base):
    __tablename__ = "checklists"

    id: Mapped[int] = mapped_column(primary_key=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id"))
    name: Mapped[str] = mapped_column(String(80))
    removed: Mapped[bool] = mapped_column(default=False)


class ChecklistItem(Base):
    __tablename__ = "checklist_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id"))
    checklist_id: Mapped[int | None] = mapped_column(ForeignKey("checklists.id"))
    text: Mapped[str] = mapped_column(String(200))
    done: Mapped[bool] = mapped_column(default=False)
    removed: Mapped[bool] = mapped_column(default=False)


class Attachment(Base):
    __tablename__ = "attachments"

    id: Mapped[int] = mapped_column(primary_key=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id"))
    name: Mapped[str] = mapped_column(String(200))
    size: Mapped[int]
    # Nome no disco, sorteado; o nome enviado pela pessoa nunca vira caminho
    stored_as: Mapped[str] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(default=now)


class Comment(Base):
    __tablename__ = "comments"

    id: Mapped[int] = mapped_column(primary_key=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id"))
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    body: Mapped[str] = mapped_column(Text)
    edited_at: Mapped[datetime | None]
    created_at: Mapped[datetime] = mapped_column(default=now)


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id"))
    text: Mapped[str] = mapped_column(String(300))
    # So nos avisos de prazo: impede avisar duas vezes a mesma coisa
    due_key: Mapped[str | None] = mapped_column(String(20))
    read: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(default=now)


class AuditDashboard(Base):
    """Layout do painel de Analiticos, o mesmo para todos. So existe a linha 1."""

    __tablename__ = "audit_dashboard"

    id: Mapped[int] = mapped_column(primary_key=True)
    widgets: Mapped[str] = mapped_column(Text)
    updated_by: Mapped[str] = mapped_column(String(120))
    updated_at: Mapped[datetime] = mapped_column(default=now)


class Group(Base):
    __tablename__ = "groups"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80), unique=True)
    # O grupo padrao vale para todo mundo, sem lista de participantes
    is_default: Mapped[bool] = mapped_column(default=False)


class GroupArea(Base):
    """Area em que um grupo entra: quem esta no grupo participa dela enquanto estiver nele."""

    __tablename__ = "group_areas"

    group_id: Mapped[int] = mapped_column(ForeignKey("groups.id"), primary_key=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("workspaces.id"), primary_key=True)


class GroupMember(Base):
    __tablename__ = "group_members"

    group_id: Mapped[int] = mapped_column(ForeignKey("groups.id"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)


class Grant(Base):
    """Uma permissao dada a uma pessoa ou a um grupo. Sem area, vale no sistema todo. So soma, nunca nega."""

    __tablename__ = "grants"

    id: Mapped[int] = mapped_column(primary_key=True)
    subject_type: Mapped[str] = mapped_column(String(5))
    subject_id: Mapped[int]
    workspace_id: Mapped[int | None]
    key: Mapped[str] = mapped_column(String(40))


class Appearance(Base):
    """Marca da instalacao. Uma linha so."""

    __tablename__ = "appearance"

    id: Mapped[int] = mapped_column(primary_key=True)
    company_name: Mapped[str] = mapped_column(String(60))
    primary_color: Mapped[str] = mapped_column(String(7))
    secondary_color: Mapped[str] = mapped_column(String(7))
    logo: Mapped[str | None] = mapped_column(String(60))
    favicon: Mapped[str | None] = mapped_column(String(60))
    # Enderecos do logo e do favicon do portal, quando o task roda dentro do BIHoster
    portal_logo: Mapped[str | None] = mapped_column(String(500))
    portal_favicon: Mapped[str | None] = mapped_column(String(500))
    site_url: Mapped[str | None] = mapped_column(String(254))
    support_email: Mapped[str | None] = mapped_column(String(254))
    timezone: Mapped[str | None] = mapped_column(String(60))
    force_https: Mapped[bool | None] = mapped_column(default=False)
    login_layout: Mapped[str | None] = mapped_column(String(10))
    login_image: Mapped[str | None] = mapped_column(String(60))
    allow_registration: Mapped[bool | None] = mapped_column(default=False)
    google_enabled: Mapped[bool | None] = mapped_column(default=False)
    google_client_id: Mapped[str | None] = mapped_column(String(200))
    google_domains: Mapped[str | None] = mapped_column(String(500))
    # Textos das telas de aviso, em JSON; so o que foi personalizado
    texts: Mapped[str | None] = mapped_column(Text)


class EmailSettings(Base):
    __tablename__ = "email_settings"

    id: Mapped[int] = mapped_column(primary_key=True)
    host: Mapped[str | None] = mapped_column(String(200))
    port: Mapped[int | None]
    security: Mapped[str | None] = mapped_column(String(10))
    username: Mapped[str | None] = mapped_column(String(200))
    # Cifrada com a chave que fica na pasta de dados
    password: Mapped[str | None] = mapped_column(String(1000))
    from_email: Mapped[str | None] = mapped_column(String(254))
    from_name: Mapped[str | None] = mapped_column(String(100))
    allowed_domains: Mapped[str | None] = mapped_column(String(500))
    logo: Mapped[str | None] = mapped_column(String(60))


class EmailTemplate(Base):
    """So o que o administrador reescreveu; sem linha, vale o texto padrao."""

    __tablename__ = "email_templates"

    key: Mapped[str] = mapped_column(String(30), primary_key=True)
    subject: Mapped[str | None] = mapped_column(String(150))
    body: Mapped[str | None] = mapped_column(String(3000))
    button: Mapped[str | None] = mapped_column(String(40))


class PasswordReset(Base):
    """Do link de redefinicao fica aqui so o hash."""

    __tablename__ = "password_resets"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    expires_at: Mapped[datetime]


class SavedFilter(Base):
    """Filtro de relatorio que a pessoa guardou com um nome. So ela ve."""

    __tablename__ = "saved_filters"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    name: Mapped[str] = mapped_column(String(40))
    # O que estava escolhido na tela, em JSON
    filters: Mapped[str] = mapped_column(Text)


class Automation(Base):
    """Uma regra por coluna: o que muda sozinho quando a tarefa entra nela."""

    __tablename__ = "automations"

    id: Mapped[int] = mapped_column(primary_key=True)
    column_id: Mapped[int] = mapped_column(ForeignKey("columns.id"), unique=True)
    assignee_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    priority: Mapped[str | None] = mapped_column(String(10))
    # Prazo: hoje mais tantos dias
    due_days: Mapped[int | None]


class Sprint(Base):
    __tablename__ = "sprints"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))
    name: Mapped[str] = mapped_column(String(60))
    goal: Mapped[str] = mapped_column(String(300), default="")
    start: Mapped[date]
    end: Mapped[date]
    active: Mapped[bool] = mapped_column(default=False)
    closed_at: Mapped[datetime | None]
    # Como estava no encerramento, em JSON, porque depois as tarefas mudam
    result: Mapped[str | None] = mapped_column(Text)
