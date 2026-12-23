"""Anexos de tarefa. Ficam em DATA_DIR/attachments, fora de qualquer pasta publica, e so saem por rota que confere a area."""

import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import db as database
from app import access, security
from app.db import get_db
from app.models import Attachment, User, Workspace
from app.projects import _task
from app.schemas import AttachmentOut
from app.workspaces import member_workspace

router = APIRouter(prefix="/api/workspaces/{workspace_id}/tasks/{task_id}/attachments")
MAX_BYTES = 10 * 1024 * 1024


def _folder():
    folder = database.DATA_DIR / "attachments"
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def _clean_name(raw: str | None) -> str:
    base = (raw or "").replace("\\", "/").rsplit("/", 1)[-1]
    name = "".join(c for c in base if c.isprintable()).strip()
    return name[-200:] or "arquivo"


@router.get("", response_model=list[AttachmentOut])
def list_attachments(task_id: int, workspace: Workspace = Depends(member_workspace), db: Session = Depends(get_db)):
    task = _task(db, workspace, task_id)
    return db.scalars(select(Attachment).where(Attachment.task_id == task.id).order_by(Attachment.id)).all()


@router.post("", response_model=AttachmentOut, status_code=201)
def upload(task_id: int, file: UploadFile, x_taskhoster: str | None = Header(default=None),
           workspace: Workspace = Depends(member_workspace), user: User = Depends(security.current_user),
           db: Session = Depends(get_db)):
    # Um formulario de outro site do mesmo dominio enviaria o cookie, mas nao consegue mandar cabecalho proprio
    if x_taskhoster is None:
        raise HTTPException(400, "Envio recusado")
    access.require(db, user, "tarefa.anexar", workspace.id)
    task = _task(db, workspace, task_id)
    content = file.file.read(MAX_BYTES + 1)
    if len(content) > MAX_BYTES:
        raise HTTPException(413, "O arquivo passa de 10 MB")
    attachment = Attachment(task_id=task.id, name=_clean_name(file.filename), size=len(content),
                            stored_as=uuid.uuid4().hex)
    path = _folder() / attachment.stored_as
    path.write_bytes(content)
    try:
        db.add(attachment)
        security.audit(db, user, "anexo_enviado", f"TH-{task.id}", workspace_id=workspace.id, task_id=task.id,
                       detail=f'anexou "{attachment.name}"')
        db.commit()
    except Exception:
        path.unlink(missing_ok=True)
        raise
    return attachment


@router.get("/{attachment_id}")
def download(task_id: int, attachment_id: int, workspace: Workspace = Depends(member_workspace),
             db: Session = Depends(get_db)):
    task = _task(db, workspace, task_id)
    attachment = db.get(Attachment, attachment_id)
    if not attachment or attachment.task_id != task.id:
        raise HTTPException(404, "Anexo não encontrado")
    path = _folder() / attachment.stored_as
    if not path.is_file():
        raise HTTPException(404, "O arquivo não está mais no servidor")
    # Sempre baixa, nunca abre dentro do sistema: um HTML anexado rodaria com a sessao da pessoa
    return FileResponse(path, filename=attachment.name, media_type="application/octet-stream",
                        headers={"X-Content-Type-Options": "nosniff"})
