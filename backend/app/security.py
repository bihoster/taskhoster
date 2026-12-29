import hashlib
import json
import secrets
import threading
import time
from datetime import timedelta
from urllib.parse import urlsplit

import bcrypt
from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import bihoster, proxy
from app.db import get_db
from app.models import AuditLog, LoginSession, User, Workspace, now

COOKIE = "th_session"
SESSION_HOURS = 12
MAX_FAILURES = 5
BLOCK_SECONDS = 300
_failures: dict[str, list[float]] = {}


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def check_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode(), password_hash.encode())


def audit(db: Session, actor: User | None, action: str, target: str = "", email: str = "",
          workspace_id: int | None = None, task_id: int | None = None, detail: str | None = None, undo: dict | None = None,
          reverts_id: int | None = None, project_id: int | None = None) -> None:
    """Entra na mesma transacao da mudanca: quem chama faz o commit."""
    # O quadro vem do caminho do pedido (ver member_workspace); com tarefa, vem dela
    project_id = project_id or db.info.get("project_id")
    db.add(AuditLog(project_id=project_id, actor_id=actor.id if actor else None, actor_email=actor.email if actor else email,
                    action=action, target=target, workspace_id=workspace_id,
                    task_id=task_id, detail=detail, undo=json.dumps(undo) if undo else None, reverts_id=reverts_id))


def too_many_failures(key: str) -> bool:
    recent = [t for t in _failures.get(key, []) if time.monotonic() - t < BLOCK_SECONDS]
    _failures[key] = recent
    return len(recent) >= MAX_FAILURES


def add_failure(key: str) -> None:
    _failures.setdefault(key, []).append(time.monotonic())


def clear_failures(key: str | None = None) -> None:
    if key is None:
        _failures.clear()
    else:
        _failures.pop(key, None)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def start_session(db: Session, user: User, request: Request, response: Response) -> None:
    token = secrets.token_urlsafe(32)
    db.add(LoginSession(token_hash=token_hash(token), user_id=user.id,
                        expires_at=now() + timedelta(hours=SESSION_HOURS)))
    response.set_cookie(COOKIE, token, max_age=SESSION_HOURS * 3600, httponly=True, samesite="strict",
                        secure=proxy.scheme(request) == "https")


# A primeira tela faz varios pedidos ao mesmo tempo, e so um pode criar a pessoa
_arrival_lock = threading.Lock()


def _follow_portal(db: Session, user: User, identity: dict) -> None:
    """Nome e foto sao os do BIHoster. O portal troca o nome do arquivo da foto a cada login com o Google, entao a
    auditoria so registra quando a foto aparece ou some."""
    name = identity["name"] if len(identity["name"]) >= 2 else user.name
    picture = identity["picture"]
    if (name, picture) == (user.name, user.picture_url):
        return
    with _arrival_lock:
        if name != user.name:
            user.name = name
            audit(db, user, "nome_alterado", user.email, detail="nome atualizado pelo BIHoster")
        if bool(picture) != bool(user.picture_url):
            audit(db, user, "foto_alterada", user.email, detail="foto do BIHoster")
        user.picture_url = picture
        db.commit()


def _from_bihoster(request: Request, db: Session) -> User:
    """Quem chega pelo portao. Na primeira visita a conta e criada; o BIHoster diz quem e administrador."""
    # importa aqui para nao fechar um ciclo
    from app.appearance import follow_portal as follow_brand
    from app.workspaces import create_workspace

    identity = bihoster.read(request.headers.get(bihoster.HEADER))
    if identity is None:
        raise HTTPException(401, "Entre pelo BIHoster para continuar")
    # O cookie do portao vale para os subdominios vizinhos, entao mudanca so parte das proprias telas
    origin = request.headers.get("origin")
    if request.method not in ("GET", "HEAD", "OPTIONS") and origin and urlsplit(origin).netloc != request.headers.get("host"):
        raise HTTPException(403, "Pedido vindo de outro endereço")
    with _arrival_lock:
        user = db.scalar(select(User).where(func.lower(User.email) == identity["email"]))
        if user is None:
            # A senha e sorteada e ninguem sabe: por este modo nao se entra com senha
            user = User(email=identity["email"], name=identity["name"] or identity["email"], is_admin=identity["admin"],
                        registered_via="bihoster", password_hash=hash_password(secrets.token_urlsafe(32)),
                        picture_url=identity["picture"])
            db.add(user)
            db.flush()
            audit(db, user, "pessoa_criada", user.email, detail="primeira entrada pelo BIHoster")
            if user.is_admin and not db.scalar(select(func.count(Workspace.id))):
                create_workspace(db, "Geral", user)
            db.commit()
        elif user.is_admin != identity["admin"]:
            user.is_admin = identity["admin"]
            audit(db, user, "permissoes_alteradas", user.email,
                  detail="virou administrador pelo BIHoster" if user.is_admin else "deixou de ser administrador pelo BIHoster")
            db.commit()
    if not user.active:
        raise HTTPException(403, "Sua conta está desativada")
    _follow_portal(db, user, identity)
    with _arrival_lock:
        follow_brand(db, user, identity["brand"])
    return user


def current_user(request: Request, db: Session = Depends(get_db)) -> User:
    if bihoster.enabled():
        return _from_bihoster(request, db)
    token = request.cookies.get(COOKIE)
    session = db.get(LoginSession, token_hash(token)) if token else None
    user = db.get(User, session.user_id) if session and session.expires_at > now() else None
    if user is None or not user.active:
        raise HTTPException(401, "Entre para continuar")
    return user


def admin_user(user: User = Depends(current_user)) -> User:
    if not user.is_admin:
        raise HTTPException(403, "Só um administrador pode fazer isso")
    return user
