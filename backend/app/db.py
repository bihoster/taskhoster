import os
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

DATA_DIR = Path(os.environ.get("DATA_DIR", Path(__file__).resolve().parents[1] / "data"))


class Base(DeclarativeBase):
    pass


engine = create_engine(f"sqlite:///{DATA_DIR / 'taskhoster.db'}", connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


def init_db(bind=engine) -> None:
    Base.metadata.create_all(bind)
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
