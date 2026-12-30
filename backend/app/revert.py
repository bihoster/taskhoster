"""Desfaz uma acao registrada. Nada some do historico: a reversao e um registro novo que aponta para o original."""

import json
from datetime import date

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import access, security
from app.membership import sees_project, takes_part
from app.models import AuditLog, BoardColumn, Lane, LoginSession, Membership, Project, Sprint, Task, User, Workspace

CHANGED = "O item mudou depois desta ação, então ela não pode ser revertida."


def summary(undo: dict) -> str:
    if undo["type"] == "task":
        return "A tarefa volta ao valor que tinha antes desta mudança."
    if undo["type"] == "member":
        return "A pessoa sai da área." if undo["added"] else "A pessoa volta para a área."
    return "O usuário é desativado." if undo["after"] else "O usuário é reativado."


def allowed(db: Session, user: User, log: AuditLog) -> bool:
    """Reverter pede a permissao de reverter e tambem a de fazer a mudanca."""
    kind, area = json.loads(log.undo)["type"], log.workspace_id
    if not access.can(db, user, "auditoria.reverter", area):
        return False
    if area and db.get(Workspace, area).archived:
        return False
    if kind == "task":
        board = db.get(Task, json.loads(log.undo)["task_id"]).project_id
        return takes_part(db, area, user.id) and sees_project(db, board, user.id) and "tarefa.editar" in access.keys_for(db, user, area, board)
    if kind == "member":
        return access.can(db, user, "area.participantes", area) and (user.is_admin or takes_part(db, area, user.id))
    return access.can(db, user, "usuarios.gerenciar")


def revert(db: Session, actor: User, log_id: int) -> str:
    log = db.get(AuditLog, log_id)
    if not log or not log.undo or db.scalar(select(AuditLog.id).where(AuditLog.reverts_id == log_id)):
        raise HTTPException(404, "Esta ação não pode ser revertida")
    if not allowed(db, actor, log):
        raise HTTPException(403, "Você não tem permissão para reverter esta ação")
    undo = json.loads(log.undo)
    extra = {"reverts_id": log.id, "workspace_id": log.workspace_id}
    if undo["type"] == "task":
        task, field = db.get(Task, undo["task_id"]), undo["field"]
        before, after = undo["before"], undo["after"]
        # Registro de quando a tarefa tinha um responsavel so
        if field == "assignee_id":
            field, before, after = "assignee_ids", [before] if before else [], [after] if after else []
        now_value = getattr(task, field)
        if (now_value.isoformat() if isinstance(now_value, date) else now_value) != after:
            raise HTTPException(409, CHANGED)
        if field in ("due", "start") and before:
            before = date.fromisoformat(before)
        if field == "column_id":
            column = db.get(BoardColumn, before)
            if not column or column.project_id != task.project_id or column.removed:
                raise HTTPException(409, CHANGED)
        if field == "lane_id" and before is not None:
            lane = db.get(Lane, before)
            if not lane or lane.project_id != task.project_id or lane.removed:
                raise HTTPException(409, CHANGED)
        if field == "sprint_id" and before is not None and (not db.get(Sprint, before) or db.get(Sprint, before).closed_at):
            raise HTTPException(409, CHANGED)
        if field == "assignee_ids":
            area = db.get(Project, task.project_id).workspace_id
            for person in set(before) - set(task.assignee_ids):
                if not takes_part(db, area, person):
                    raise HTTPException(409, "A pessoa que era responsável saiu da área.")
                if not sees_project(db, task.project_id, person):
                    raise HTTPException(409, "A pessoa que era responsável saiu do projeto.")
        if field == "archived" and not before and db.get(BoardColumn, task.column_id).removed:
            raise HTTPException(409, "A coluna desta tarefa foi excluída. Restaure pelo próprio cartão.")
        setattr(task, field, before)
        security.audit(db, actor, "tarefa_alterada", f"TH-{task.id}", task_id=task.id,
                       detail=f"reverteu: {log.detail}", project_id=task.project_id, **extra)
    elif undo["type"] == "member":
        person = db.get(User, undo["user_id"])
        row = db.get(Membership, (log.workspace_id, person.id))
        if bool(row) != undo["added"]:
            raise HTTPException(409, CHANGED)
        if row:
            db.delete(row)
            security.audit(db, actor, "pessoa_removida_da_area", person.email, **extra)
        else:
            db.add(Membership(workspace_id=log.workspace_id, user_id=person.id))
            security.audit(db, actor, "pessoa_incluida_na_area", person.email, **extra)
    else:
        person = db.get(User, undo["user_id"])
        if person.is_admin and not actor.is_admin:
            raise HTTPException(403, "Só um administrador mexe em um administrador")
        if person.active != undo["after"] or person.id == actor.id:
            raise HTTPException(409, CHANGED)
        person.active = not undo["after"]
        if not person.active:
            for session in db.scalars(select(LoginSession).where(LoginSession.user_id == person.id)):
                db.delete(session)
        security.audit(db, actor, "pessoa_reativada" if person.active else "pessoa_desativada", person.email, **extra)
    db.commit()
    return summary(undo)
