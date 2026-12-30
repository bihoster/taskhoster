from datetime import date, datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(max_length=72)

    @field_validator("email")
    @classmethod
    def lower_email(cls, value: str) -> str:
        return value.lower()

    @field_validator("password")
    @classmethod
    def fits_bcrypt(cls, value: str) -> str:
        # O bcrypt so aceita 72 bytes, e letra acentuada conta como dois
        if len(value.encode()) > 72:
            raise ValueError("senha longa demais")
        return value


class NewUser(Credentials):
    name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=10, max_length=72)


class UserPatch(BaseModel):
    active: bool


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    picture_url: str | None = None
    email: str
    name: str
    is_admin: bool
    active: bool
    created_at: datetime
    google: bool
    # Preenchido quando a entrada e pelo BIHoster: nao ha senha, e Sair volta para la
    portal: str | None = None


class MemberOut(UserOut):
    # De onde vem o acesso: convite direto, grupos, ou os dois
    invited: bool = False
    via_groups: list[str] = []


class AreaFields(BaseModel):
    description: str | None = Field(default=None, max_length=300)
    color: str | None = Field(default=None, pattern="^#[0-9a-fA-F]{6}$")
    # Vazio volta para a inicial do nome
    symbol: str | None = Field(default=None, pattern="^[a-z0-9_]{0,30}$")

    @field_validator("name", "description", mode="before", check_fields=False)
    @classmethod
    def trim(cls, value):
        return value.strip() if isinstance(value, str) else value


class NewWorkspace(AreaFields):
    name: str = Field(min_length=2, max_length=80)
    member_ids: list[int] = Field(default_factory=list, max_length=200)


class WorkspacePatch(AreaFields):
    public: bool | None = None
    # Ausente mantem; descricao vazia apaga
    name: str | None = Field(default=None, min_length=2, max_length=80)


class WorkspaceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None = None
    color: str | None = None
    symbol: str | None = None
    icon_url: str | None = None
    archived: bool | None = False
    public: bool | None = False


class NewMember(BaseModel):
    user_id: int


def _trim(value):
    return value.strip() if isinstance(value, str) else value


class Named(BaseModel):
    name: str = Field(min_length=1, max_length=60)

    trim = field_validator("name", mode="before")(_trim)


class NewProject(Named):
    folder_id: int | None = None


class Responsible(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    picture_url: str | None = None


class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str


class ProjectListOut(ProjectOut):
    description: str | None = None
    # Sem contar as arquivadas
    tasks: int = 0
    # Abertas sao as nao concluidas; atrasadas, as abertas com prazo vencido; e o proximo prazo entre as que faltam
    open: int = 0
    overdue: int = 0
    next_due: date | None = None
    restricted: bool = False
    created_at: datetime | None = None
    # As permissoes de quadro de quem pediu, e se pode mudar o acesso
    keys: list[str] = []
    manage: bool = False
    folder_id: int | None = None
    situation: str = "planejado"
    owner_id: int | None = None
    responsibles: list[Responsible] = []
    # Se quem pediu pode editar tarefas, e entao assumir um projeto livre
    edit: bool = False
    # Tempo somado das tarefas
    seconds: int = 0


class ProjectPatch(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=60)
    archived: bool | None = None
    # Vazio apaga a descricao
    description: str | None = Field(None, max_length=2000)

    trim = field_validator("name", "description", mode="before")(_trim)


class MyTask(BaseModel):
    assignees: list[str] = []
    task_id: int
    title: str
    due: date | None
    priority: str
    column: str
    workspace_id: int
    project_id: int
    area: str
    project: str


class ColumnOut(ProjectOut):
    # Se o tempo conta nesta coluna
    timed: bool = False

    @field_validator("timed", mode="before")
    @classmethod
    def unset(cls, value):
        return bool(value)


class LaneOut(ProjectOut):
    pass


class NewTask(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    column_id: int
    lane_id: int | None = None

    trim = field_validator("title", mode="before")(_trim)


class TaskPatch(BaseModel):
    """So os campos enviados mudam. `assignee_ids` aceita lista vazia e `due` aceita vazio para limpar."""

    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=10000)
    column_id: int | None = None
    lane_id: int | None = None
    assignee_ids: list[int] | None = Field(default=None, max_length=50)
    start: date | None = None
    due: date | None = None
    priority: Literal["Alta", "Média", "Baixa"] | None = None
    kind: Literal["Tarefa", "Bug", "História"] | None = None
    # Vazio tira a capa
    cover: str | None = Field(default=None, pattern="^#[0-9a-f]{6}$")
    done: bool | None = None
    points: Literal[1, 2, 3, 5, 8, 13] | None = None
    sprint_id: int | None = None
    archived: bool | None = None
    # Vazio para de repetir
    recurrence: Literal["diaria", "semanal", "quinzenal", "mensal"] | None = None
    # Vazio tira o solicitante
    requester: str | None = Field(default=None, max_length=80)

    @field_validator("requester")
    @classmethod
    def clean_requester(cls, value: str | None) -> str | None:
        return (value or "").strip() or None
    # Coloca antes desta tarefa; vazio poe no fim da coluna
    before_id: int | None = None

    trim = field_validator("title", mode="before")(_trim)


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    column_id: int
    lane_id: int | None
    title: str
    description: str
    assignee_ids: list[int] = []
    due: date | None
    priority: str
    kind: str = "Tarefa"
    cover: str | None = None
    done: bool = False
    archived: bool = False
    comments: int = 0
    files: int = 0
    label_ids: list[int] = []
    check_done: int = 0
    check_total: int = 0
    seconds: int = 0
    running: bool = False
    requester: str | None = None
    start: date | None = None
    parent_id: int | None = None
    depends: list[int] = []
    recurrence: str | None = None
    points: int | None = None
    sprint_id: int | None = None
    created_at: datetime

    # O banco guarda em UTC sem marcar o fuso
    @field_validator("created_at")
    @classmethod
    def utc(cls, value: datetime) -> datetime:
        return value.replace(tzinfo=timezone.utc)


class NewSubtask(BaseModel):
    title: str = Field(min_length=1, max_length=200)


class ColumnMove(BaseModel):
    index: int = Field(ge=0, le=1000)


class LabelData(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    color: str = Field(pattern="^#[0-9a-f]{6}$")

    trim = field_validator("name", mode="before")(_trim)


class LabelOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    color: str


class NewItem(BaseModel):
    text: str = Field(min_length=1, max_length=200)

    checklist_id: int | None = None

    trim = field_validator("text", mode="before")(_trim)


class ChecklistName(BaseModel):
    name: str = Field(min_length=1, max_length=80)

    trim = field_validator("name", mode="before")(_trim)


class ItemPatch(BaseModel):
    done: bool


class ChecklistOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    text: str
    done: bool


class ChecklistGroupOut(BaseModel):
    id: int
    name: str
    items: list[ChecklistOut]


class BoardOut(BaseModel):
    columns: list[ColumnOut]
    lanes: list[LaneOut]
    labels: list[LabelOut] = []
    tasks: list[TaskOut]


class HistoryOut(BaseModel):
    who: str
    what: str
    at: datetime


class AttachmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    size: int


class NewComment(BaseModel):
    body: str = Field(min_length=1, max_length=5000)

    trim = field_validator("body", mode="before")(_trim)


class CommentOut(BaseModel):
    id: int
    who: str
    body: str
    at: datetime
    # So o autor pode editar
    mine: bool
    edited: bool


class NotificationOut(BaseModel):
    id: int
    text: str
    read: bool
    at: datetime
    # 'late' ou 'soon' nos avisos de prazo
    kind: str | None = None
    workspace_id: int
    project_id: int
    task_id: int


class NewName(BaseModel):
    name: str = Field(min_length=2, max_length=120)

    trim = field_validator("name", mode="before")(_trim)


class NewPassword(BaseModel):
    current_password: str = Field(max_length=72)
    new_password: str = Field(min_length=10, max_length=72)


class SearchResult(BaseModel):
    workspace_id: int
    project_id: int
    task_id: int
    title: str
    area: str
