import os
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

DATA_DIR = Path(os.environ.get("DATA_DIR", Path(__file__).resolve().parents[1] / "data"))


class Base(DeclarativeBase):
    pass


engine = create_engine(f"sqlite:///{DATA_DIR / 'taskhoster.db'}", connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


def _add_missing_columns(bind) -> None:
    """create_all nao altera tabela que ja existe; coluna nova entra aqui e precisa aceitar vazio."""
    with bind.begin() as connection:
        existing = {row[1] for row in connection.exec_driver_sql("PRAGMA table_info(audit_log)")}
        for name, kind in (("workspace_id", "INTEGER"), ("task_id", "INTEGER"), ("detail", "TEXT"),
                           ("undo", "TEXT"), ("reverts_id", "INTEGER")):
            if name not in existing:
                connection.exec_driver_sql(f"ALTER TABLE audit_log ADD COLUMN {name} {kind}")
        if "lane_id" not in {row[1] for row in connection.exec_driver_sql("PRAGMA table_info(tasks)")}:
            connection.exec_driver_sql("ALTER TABLE tasks ADD COLUMN lane_id INTEGER REFERENCES lanes(id)")
        if "position" not in {row[1] for row in connection.exec_driver_sql("PRAGMA table_info(tasks)")}:
            connection.exec_driver_sql("ALTER TABLE tasks ADD COLUMN position INTEGER")
            # As que ja existem ficam na ordem em que foram criadas
            connection.exec_driver_sql("UPDATE tasks SET position = id")
        existing = {row[1] for row in connection.exec_driver_sql("PRAGMA table_info(tasks)")}
        for name, kind in (("kind", "VARCHAR(10) NOT NULL DEFAULT 'Tarefa'"), ("cover", "VARCHAR(7)"),
                           ("done", "BOOLEAN NOT NULL DEFAULT 0"), ("archived", "BOOLEAN NOT NULL DEFAULT 0"),
                           ("requester", "VARCHAR(80)"), ("start", "DATE"), ("parent_id", "INTEGER REFERENCES tasks(id)"),
                           ("recurrence", "VARCHAR(10)"), ("points", "INTEGER"), ("sprint_id", "INTEGER")):
            if name not in existing:
                connection.exec_driver_sql(f"ALTER TABLE tasks ADD COLUMN {name} {kind}")
        for table in ("columns", "lanes"):
            if "removed" not in {row[1] for row in connection.exec_driver_sql(f"PRAGMA table_info({table})")}:
                connection.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN removed BOOLEAN")
        existing = {row[1] for row in connection.exec_driver_sql("PRAGMA table_info(workspaces)")}
        for name, kind in (("description", "TEXT"), ("color", "TEXT"), ("icon", "TEXT"), ("archived", "BOOLEAN"), ("symbol", "TEXT"), ("public", "BOOLEAN")):
            if name not in existing:
                connection.exec_driver_sql(f"ALTER TABLE workspaces ADD COLUMN {name} {kind}")
        existing = {row[1] for row in connection.exec_driver_sql("PRAGMA table_info(sprints)")}
        for name, kind in (("closed_at", "DATETIME"), ("result", "TEXT")):
            if name not in existing:
                connection.exec_driver_sql(f"ALTER TABLE sprints ADD COLUMN {name} {kind}")
        existing = {row[1] for row in connection.exec_driver_sql("PRAGMA table_info(projects)")}
        for name, kind in (("archived", "BOOLEAN"), ("description", "TEXT")):
            if name not in existing:
                connection.exec_driver_sql(f"ALTER TABLE projects ADD COLUMN {name} {kind}")
        existing = {row[1] for row in connection.exec_driver_sql("PRAGMA table_info(users)")}
        for name, kind in (("registered_via", "TEXT"), ("google_linked", "BOOLEAN"), ("picture_url", "TEXT")):
            if name not in existing:
                connection.exec_driver_sql(f"ALTER TABLE users ADD COLUMN {name} {kind}")
        if "edited_at" not in {row[1] for row in connection.exec_driver_sql("PRAGMA table_info(comments)")}:
            connection.exec_driver_sql("ALTER TABLE comments ADD COLUMN edited_at DATETIME")
        if "due_key" not in {row[1] for row in connection.exec_driver_sql("PRAGMA table_info(notifications)")}:
            connection.exec_driver_sql("ALTER TABLE notifications ADD COLUMN due_key VARCHAR(20)")
        # Aviso comum tem a chave vazia, e o SQLite nao considera vazios como repetidos
        connection.exec_driver_sql("CREATE UNIQUE INDEX IF NOT EXISTS notification_due ON notifications (user_id, task_id, due_key)")
        existing = {row[1] for row in connection.exec_driver_sql("PRAGMA table_info(appearance)")}
        for name, kind in (("site_url", "TEXT"), ("support_email", "TEXT"), ("timezone", "TEXT"), ("force_https", "BOOLEAN"),
                           ("login_layout", "TEXT"), ("login_image", "TEXT"), ("texts", "TEXT"), ("portal_logo", "TEXT"), ("portal_favicon", "TEXT"),
                           ("allow_registration", "BOOLEAN"), ("google_enabled", "BOOLEAN"), ("google_client_id", "TEXT"),
                           ("google_domains", "TEXT")):
            if name not in existing:
                connection.exec_driver_sql(f"ALTER TABLE appearance ADD COLUMN {name} {kind}")


def _fill_done_at(bind) -> None:
    """Coluna nova: recupera pelo historico quando cada tarefa antiga foi concluida."""
    last = "(SELECT name FROM columns c WHERE c.project_id = tasks.project_id AND c.removed IS NOT 1 ORDER BY position DESC LIMIT 1)"
    with bind.begin() as connection:
        if "done_at" in {row[1] for row in connection.exec_driver_sql("PRAGMA table_info(tasks)")}:
            return
        connection.exec_driver_sql("ALTER TABLE tasks ADD COLUMN done_at DATETIME")
        connection.exec_driver_sql(
            "UPDATE tasks SET done_at = (SELECT MAX(a.at) FROM audit_log a WHERE a.task_id = tasks.id AND ("
            "a.detail = 'marcou como concluída' "
            f"OR a.detail LIKE 'moveu de %para \"' || {last} || '\"' "
            f"OR a.detail = 'criou a tarefa em \"' || {last} || '\"')) "
            "WHERE tasks.id IS NOT NULL"
        )


def _add_board_columns(bind) -> None:
    """Colunas dos niveis por quadro em bancos que ja existiam."""
    with bind.begin() as connection:
        columns = (("projects", "base_level", "INTEGER"), ("project_access", "level", "INTEGER NOT NULL DEFAULT 3"),
                   ("audit_log", "project_id", "INTEGER"), ("project_access", "keys", "VARCHAR(200)"),
                   ("projects", "deleted", "BOOLEAN"), ("projects", "folder_id", "INTEGER"),
                   ("projects", "situation", "VARCHAR(12)"), ("projects", "owner_id", "INTEGER"), ("columns", "timed", "BOOLEAN"))
        for table, column, kind in columns:
            existing = {row[1] for row in connection.exec_driver_sql(f"PRAGMA table_info({table})")}
            if not existing or column in existing:
                continue
            connection.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN {column} {kind}")
            # O dono dos quadros que ja existem e quem aparece na auditoria criando cada um
            if column == "owner_id" and connection.exec_driver_sql("PRAGMA table_info(audit_log)").first():
                connection.exec_driver_sql(
                    "UPDATE projects SET owner_id = (SELECT actor_id FROM audit_log a WHERE a.project_id = projects.id "
                    "AND a.action = 'projeto_criado' ORDER BY a.id LIMIT 1)")
            # Criar quadros saiu de "Organizar o quadro": quem tinha continua criando. Roda so nesta atualizacao,
            # para nao devolver a permissao depois que alguem a tirar
            if column == "base_level" and connection.exec_driver_sql("PRAGMA table_info(grants)").first():
                connection.exec_driver_sql(
                    "INSERT INTO grants (subject_type, subject_id, workspace_id, key) "
                    "SELECT subject_type, subject_id, workspace_id, 'quadro.criar' FROM grants WHERE key = 'projeto.criar'")


def _name_checklists(bind) -> None:
    """Itens de antes dos checklists com nome vao para um chamado "Checklist", um por cartao."""
    with bind.begin() as connection:
        if "checklist_id" not in {row[1] for row in connection.exec_driver_sql("PRAGMA table_info(checklist_items)")}:
            connection.exec_driver_sql("ALTER TABLE checklist_items ADD COLUMN checklist_id INTEGER REFERENCES checklists(id)")
        loose = "FROM checklist_items WHERE checklist_id IS NULL"
        connection.exec_driver_sql(f"INSERT INTO checklists (task_id, name, removed) SELECT DISTINCT task_id, 'Checklist', 0 {loose}")
        connection.exec_driver_sql(
            "UPDATE checklist_items SET checklist_id = "
            "(SELECT MAX(c.id) FROM checklists c WHERE c.task_id = checklist_items.task_id) WHERE checklist_id IS NULL")


def _move_assignees(bind) -> None:
    """O responsavel unico de antes vira o primeiro da lista. O campo antigo fica vazio, para nao copiar de novo."""
    with bind.begin() as connection:
        if "assignee_id" not in {row[1] for row in connection.exec_driver_sql("PRAGMA table_info(tasks)")}:
            return
        connection.exec_driver_sql("INSERT OR IGNORE INTO task_assignees (task_id, user_id) "
                                   "SELECT id, assignee_id FROM tasks WHERE assignee_id IS NOT NULL")
        connection.exec_driver_sql("UPDATE tasks SET assignee_id = NULL WHERE assignee_id IS NOT NULL")


def _end_project_states(bind) -> None:
    """Projeto deixou de ser pausado ou encerrado: o encerrado vai para os arquivados e o tempo do pausado continua
    parado, agora em cada pessoa. A situacao passa a ser calculada pelos cartoes."""
    with bind.begin() as connection:
        if "paused" not in {row[1] for row in connection.exec_driver_sql("PRAGMA table_info(task_assignees)")}:
            connection.exec_driver_sql("ALTER TABLE task_assignees ADD COLUMN paused BOOLEAN")
        connection.exec_driver_sql(
            "UPDATE task_assignees SET paused = 1 WHERE task_id IN (SELECT t.id FROM tasks t "
            "JOIN projects p ON p.id = t.project_id WHERE p.situation = 'pausado')")
        connection.exec_driver_sql("UPDATE projects SET archived = 1 WHERE situation = 'encerrado'")
        connection.exec_driver_sql("UPDATE projects SET situation = NULL WHERE situation IS NOT NULL")


def init_db(bind=engine) -> None:
    from app import access  # importa aqui para nao fechar um ciclo com os modelos

    Base.metadata.create_all(bind)
    _add_missing_columns(bind)
    _fill_done_at(bind)
    _add_board_columns(bind)
    _name_checklists(bind)
    _move_assignees(bind)
    _end_project_states(bind)
    with Session(bind) as session:
        access.seed(session)
    # O banco recusa mudar a auditoria, mesmo que um codigo futuro tente
    with bind.begin() as connection:
        for action in ("update", "delete"):
            connection.exec_driver_sql(
                f"CREATE TRIGGER IF NOT EXISTS audit_no_{action} BEFORE {action} ON audit_log "
                "BEGIN SELECT RAISE(ABORT, 'a auditoria nao pode ser alterada'); END"
            )


def get_db():
    with SessionLocal() as session:
        yield session
