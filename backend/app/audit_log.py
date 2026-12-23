"""Consulta da auditoria. Cada pessoa ve os registros das suas areas; o administrador ve todos, mas sem o conteudo
das areas de que nao participa."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import security
from app.db import get_db
from app.models import AuditLog, Membership, User, Workspace
from app.schemas import AuditOptions, AuditOut

router = APIRouter(prefix="/api/audit")
PAGE = 50
# Acoes em que o alvo ou o texto revelam o que ha dentro da area
CONTENT = {"projeto_criado", "coluna_criada", "tarefa_criada", "tarefa_alterada", "comentario", "anexo_enviado"}


def _my_areas(db: Session, user: User) -> set[int]:
    return set(db.scalars(select(Membership.workspace_id).where(Membership.user_id == user.id)))


def _visible(query, user: User, areas: set[int]):
    return query if user.is_admin else query.where(AuditLog.workspace_id.in_(areas))


def _naive_utc(value: datetime) -> datetime:
    return value.astimezone(timezone.utc).replace(tzinfo=None) if value.tzinfo else value


@router.get("", response_model=AuditOut)
def entries(workspace_id: int | None = None, actor: str | None = None, action: str | None = None,
            since: datetime | None = None, until: datetime | None = None, before: int | None = Query(None, ge=1),
            user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    areas = _my_areas(db, user)
    query = _visible(select(AuditLog, Workspace.name).outerjoin(Workspace, Workspace.id == AuditLog.workspace_id),
                     user, areas)
    filters = [
        (workspace_id, lambda v: AuditLog.workspace_id == v),
        (actor, lambda v: AuditLog.actor_email == v),
        (action, lambda v: AuditLog.action == v),
        (since, lambda v: AuditLog.at >= _naive_utc(v)),
        (until, lambda v: AuditLog.at < _naive_utc(v)),
        (before, lambda v: AuditLog.id < v),
    ]
    for value, condition in filters:
        if value:
            query = query.where(condition(value))
    rows = db.execute(query.order_by(AuditLog.id.desc()).limit(PAGE + 1)).all()
    items = []
    for log, area in rows[:PAGE]:
        hidden = log.action in CONTENT and log.workspace_id not in areas
        items.append({"id": log.id, "at": log.at.replace(tzinfo=timezone.utc), "who": log.actor_email, "area": area,
                      "action": log.action, "target": "" if hidden else log.target,
                      "detail": None if hidden else log.detail, "hidden": hidden})
    return {"items": items, "more": len(rows) > PAGE}


@router.get("/options", response_model=AuditOptions)
def options(user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    areas = _my_areas(db, user)
    area_query = select(Workspace).order_by(Workspace.name)
    if not user.is_admin:
        area_query = area_query.where(Workspace.id.in_(areas))
    people = _visible(select(AuditLog.actor_email).distinct(), user, areas).order_by(AuditLog.actor_email)
    actions = _visible(select(AuditLog.action).distinct(), user, areas).order_by(AuditLog.action)
    return {"areas": db.scalars(area_query).all(), "people": db.scalars(people).all(),
            "actions": db.scalars(actions).all()}
