"""Comentarios de tarefa. Nao podem ser editados nem apagados: fazem parte do registro."""

from datetime import timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import access, security
from app.db import get_db
from app.models import Comment, Membership, User, Workspace, now
from app.notifications import mentioned, notify
from app.projects import _task
from app.schemas import CommentOut, NewComment
from app.workspaces import member_workspace

router = APIRouter(prefix="/api/workspaces/{workspace_id}/tasks/{task_id}/comments")


def _out(comment: Comment, who: str, user: User) -> dict:
    return {"id": comment.id, "who": who, "body": comment.body,
            "mine": comment.author_id == user.id, "edited": comment.edited_at is not None,
            "at": comment.created_at.replace(tzinfo=timezone.utc)}


@router.get("", response_model=list[CommentOut])
def list_comments(task_id: int, workspace: Workspace = Depends(member_workspace),
                  user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    task = _task(db, workspace, task_id)
    rows = db.execute(select(Comment, User.name).join(User, User.id == Comment.author_id)
                      .where(Comment.task_id == task.id).order_by(Comment.id))
    return [_out(comment, name, user) for comment, name in rows]


@router.post("", response_model=CommentOut, status_code=201)
def new_comment(task_id: int, data: NewComment, workspace: Workspace = Depends(member_workspace),
                user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "tarefa.comentar", workspace.id)
    task = _task(db, workspace, task_id)
    comment = Comment(task_id=task.id, author_id=user.id, body=data.body)
    db.add(comment)
    security.audit(db, user, "comentario", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                   detail="comentou")
    # So quem participa da area pode ser mencionado
    members = db.scalars(select(User).join(Membership)
                         .where(Membership.workspace_id == workspace.id, User.active)).all()
    for person in mentioned(data.body, list(members)):
        notify(db, person, user, task, f'mencionou você em TH-{task.id} "{task.title}"', "mentioned")
    db.commit()
    return _out(comment, user.name, user)


@router.patch("/{comment_id}", response_model=CommentOut)
def edit_comment(task_id: int, comment_id: int, data: NewComment, workspace: Workspace = Depends(member_workspace),
                 user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "tarefa.comentar", workspace.id)
    task = _task(db, workspace, task_id)
    comment = db.get(Comment, comment_id)
    if not comment or comment.task_id != task.id:
        raise HTTPException(404, "Comentário não encontrado")
    if comment.author_id != user.id:
        raise HTTPException(403, "Só quem escreveu pode editar o comentário")
    if data.body != comment.body:
        # O texto antigo fica no registro, para nada se perder
        security.audit(db, user, "comentario", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                       detail=f'editou um comentário. Antes: "{comment.body}"')
        comment.body, comment.edited_at = data.body, now()
        db.commit()
    return _out(comment, user.name, user)
