"""Avisos dentro do sistema. Cada pessoa ve so os seus, e so de areas de que ainda participa."""

import re
from datetime import timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app import mailer, security
from app.db import get_db
from app.models import Membership, Notification, Project, Task, User, Workspace
from app.schemas import NotificationOut

router = APIRouter(prefix="/api/notifications")


def mentioned(body: str, people: list[User]) -> list[User]:
    """Quem aparece como @Nome no texto. Os nomes longos vem primeiro, para "@Ana Maria" nao avisar a "Ana"."""
    found, rest = [], body
    for name in sorted({p.name for p in people}, key=len, reverse=True):
        rest, count = re.subn(rf"(?<!\w)@{re.escape(name)}(?!\w)", " ", rest, flags=re.IGNORECASE)
        if count:
            found += [p for p in people if p.name == name]
    return found


def notify(db: Session, person: User, actor: User, task: Task, text: str, email: str) -> None:
    """`email` diz qual modelo de e-mail acompanha o aviso."""
    if person.id != actor.id:
        if person.active:
            mailer.queue(db, person.email, email, {"saudacao": f"Olá, {person.name}.", "autor": actor.name,
                                                   "tarefa": f"TH-{task.id} {task.title}"})
        db.add(Notification(user_id=person.id, task_id=task.id, text=f"{actor.name} {text}"[:300]))


@router.get("", response_model=list[NotificationOut])
def mine(user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    rows = db.execute(
        select(Notification, Project)
        .join(Task, Task.id == Notification.task_id)
        .join(Project, Project.id == Task.project_id)
        .join(Membership, (Membership.workspace_id == Project.workspace_id) & (Membership.user_id == user.id))
        .join(Workspace, Workspace.id == Project.workspace_id)
        .where(Notification.user_id == user.id, Workspace.archived.is_not(True))
        .order_by(Notification.id.desc())
        .limit(30)
    )
    return [{"id": n.id, "text": n.text, "read": n.read, "at": n.created_at.replace(tzinfo=timezone.utc),
             "workspace_id": project.workspace_id, "project_id": project.id, "task_id": n.task_id}
            for n, project in rows]


@router.post("/read", status_code=204)
def mark_read(user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    db.execute(update(Notification).where(Notification.user_id == user.id).values(read=True))
    db.commit()
