import hashlib
import json
import secrets
import time
from datetime import timedelta

import bcrypt
from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from app import proxy
from app.db import get_db
from app.models import AuditLog, LoginSession, User, now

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
          reverts_id: int | None = None) -> None:
    """Entra na mesma transacao da mudanca: quem chama faz o commit."""
    db.add(AuditLog(actor_id=actor.id if actor else None, actor_email=actor.email if actor else email,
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


def current_user(request: Request, db: Session = Depends(get_db)) -> User:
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
