"""Cadastro das automacoes: uma regra por coluna do projeto."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import access, security
from app.db import get_db
from app.membership import takes_part
from app.models import Automation, BoardColumn, User, Workspace
from app.projects import _column, _project
from app.workspaces import member_workspace

router = APIRouter(prefix="/api/workspaces/{workspace_id}/projects/{project_id}/automations")


class Rule(BaseModel):
    column_id: int
    assignee_id: int | None = None
    priority: Literal["Alta", "M\u00e9dia", "Baixa"] | None = None
    due_days: int | None = Field(None, ge=0, le=365)


def _out(rule: Automation) -> dict:
    return {"id": rule.id, "column_id": rule.column_id, "assignee_id": rule.assignee_id,
            "priority": rule.priority, "due_days": rule.due_days}


def _sentence(db: Session, rule: Automation, column: str) -> str:
    parts = []
    if rule.assignee_id:
        parts.append(f"passar para {db.get(User, rule.assignee_id).name}")
    if rule.priority:
        parts.append(f"prioridade {rule.priority}")
    if rule.due_days is not None:
        parts.append(f"prazo em {rule.due_days} dia(s)")
    return f'ao entrar em "{column}": {", ".join(parts)}'


@router.get("")
def rules(project_id: int, workspace: Workspace = Depends(member_workspace), db: Session = Depends(get_db)):
    project = _project(db, workspace, project_id)
    query = (select(Automation).join(BoardColumn, BoardColumn.id == Automation.column_id)
             .where(BoardColumn.project_id == project.id, BoardColumn.removed.is_not(True))
             .order_by(BoardColumn.position))
    return [_out(rule) for rule in db.scalars(query)]


@router.put("")
def save_rule(project_id: int, data: Rule, workspace: Workspace = Depends(member_workspace),
              user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    """Salvar de novo na mesma coluna troca a regra."""
    access.require(db, user, "projeto.criar", workspace.id)
    project = _project(db, workspace, project_id)
    column = _column(db, project.id, data.column_id)
    if data.assignee_id is None and data.priority is None and data.due_days is None:
        raise HTTPException(422, "Escolha ao menos uma a\u00e7\u00e3o")
    if data.assignee_id is not None and not takes_part(db, workspace.id, data.assignee_id):
        raise HTTPException(400, "O respons\u00e1vel precisa participar da \u00e1rea")
    rule = db.scalar(select(Automation).where(Automation.column_id == column.id))
    if not rule:
        rule = Automation(column_id=column.id)
        db.add(rule)
    rule.assignee_id, rule.priority, rule.due_days = data.assignee_id, data.priority, data.due_days
    security.audit(db, user, "automacao_salva", f"{project.name}: {_sentence(db, rule, column.name)}",
                   workspace_id=workspace.id)
    db.commit()
    return _out(rule)


@router.delete("/{rule_id}", status_code=204)
def delete_rule(project_id: int, rule_id: int, workspace: Workspace = Depends(member_workspace),
                user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "projeto.criar", workspace.id)
    project = _project(db, workspace, project_id)
    rule = db.get(Automation, rule_id)
    column = db.get(BoardColumn, rule.column_id) if rule else None
    if not column or column.project_id != project.id:
        raise HTTPException(404, "Automa\u00e7\u00e3o n\u00e3o encontrada")
    security.audit(db, user, "automacao_excluida", f"{project.name}: {_sentence(db, rule, column.name)}",
                   workspace_id=workspace.id)
    db.delete(rule)
    db.commit()
