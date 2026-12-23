"""Entrar sem ter sido cadastrado por alguem: criacao de conta pela tela de login e login com o Google.

Conta nova nunca e de administrador e nao participa de nenhuma area: nao ve nada ate alguem incluir.
"""

import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app import mailer, security
from app.appearance import current
from app.db import get_db
from app.models import LoginSession, PasswordReset, User, now
from app.schemas import Credentials, NewUser, UserOut

router = APIRouter(prefix="/api/auth")
RESET_MINUTES = 60


class GoogleIn(BaseModel):
    id_token: str = Field(max_length=4096)


class ForgotIn(BaseModel):
    email: str = Field(max_length=254)


class ResetIn(BaseModel):
    token: str = Field(max_length=100)
    password: str = Field(min_length=10, max_length=72)

    @field_validator("password")
    @classmethod
    def fits_bcrypt(cls, value: str) -> str:
        return Credentials.fits_bcrypt(value)


def reset_available(db: Session) -> bool:
    return mailer.configured(mailer.settings(db)) and bool(current(db)["site_url"])


def verify_google_token(token: str, client_id: str) -> dict:
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token

    return id_token.verify_oauth2_token(token, google_requests.Request(), client_id)


def _limit(request: Request, kind: str) -> str:
    key = f"{kind}|{request.client.host if request.client else ''}"
    if security.too_many_failures(key):
        raise HTTPException(429, "Muitas tentativas. Espere alguns minutos.")
    return key


@router.post("/register", response_model=UserOut, status_code=201)
def register(data: NewUser, request: Request, db: Session = Depends(get_db)):
    if not current(db)["allow_registration"] or not db.scalar(select(func.count(User.id))):
        raise HTTPException(403, "A criação de conta está desativada")
    # Toda tentativa conta, para ninguem criar contas ou testar e-mails em serie
    security.add_failure(_limit(request, "cadastro"))
    if db.scalar(select(User).where(User.email == data.email)):
        raise HTTPException(409, "Já existe uma pessoa com este e-mail")
    user = User(email=data.email, name=data.name.strip(), registered_via="self",
                password_hash=security.hash_password(data.password))
    db.add(user)
    db.flush()
    security.audit(db, user, "conta_criada", user.email)
    db.commit()
    return user


@router.post("/google", response_model=UserOut)
def google_login(data: GoogleIn, request: Request, response: Response, db: Session = Depends(get_db)):
    brand = current(db)
    if not brand["google_enabled"] or not brand["google_client_id"] or not db.scalar(select(func.count(User.id))):
        raise HTTPException(403, "O login com Google está desativado")
    key = _limit(request, "google")
    try:
        payload = verify_google_token(data.id_token, brand["google_client_id"])
    except ValueError:
        security.add_failure(key)
        raise HTTPException(401, "O Google não confirmou este acesso") from None
    email = str(payload.get("email", "")).strip().lower()
    if not email or payload.get("email_verified") is not True:
        raise HTTPException(401, "O Google não confirmou o e-mail desta conta")

    domains = [d.strip().lower() for d in (brand["google_domains"] or "").split(",") if d.strip()]
    listed = email.rsplit("@", 1)[-1] in domains
    if domains and not listed:
        raise HTTPException(403, "O domínio deste e-mail não pode entrar com o Google aqui")

    user = db.scalar(select(User).where(User.email == email))
    if user and not user.active:
        raise HTTPException(403, "Sua conta está desativada. Fale com quem administra o sistema.")
    if not user:
        # Um dominio liberado pelo administrador entra mesmo com o cadastro pela tela fechado
        if not brand["allow_registration"] and not listed:
            raise HTTPException(403, "A criação de conta está desativada")
        name = str(payload.get("name") or email.split("@")[0]).strip()[:120]
        user = User(email=email, name=name, registered_via="google", google_linked=True,
                    password_hash=security.hash_password(secrets.token_urlsafe(32)))
        db.add(user)
        db.flush()
        security.audit(db, user, "conta_criada", user.email, detail="pelo Google")
    elif not user.google_linked:
        # Quem criou a conta sozinho nao provou que o e-mail era seu. O Google provou agora: a senha antiga e as
        # sessoes abertas saem, para quem cadastrou o e-mail de outra pessoa nao continuar entrando.
        if user.registered_via == "self":
            user.password_hash = security.hash_password(secrets.token_urlsafe(32))
            db.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
        user.google_linked = True
    security.audit(db, user, "entrou", detail="pelo Google")
    security.start_session(db, user, request, response)
    db.commit()
    return user


@router.post("/forgot", status_code=204)
def forgot(data: ForgotIn, request: Request, db: Session = Depends(get_db)):
    """Responde igual exista ou nao a conta, para ninguem descobrir quem tem cadastro."""
    if not reset_available(db):
        raise HTTPException(403, "A redefinição por e-mail não está disponível")
    email = data.email.strip().lower()
    security.add_failure(_limit(request, "esqueci"))
    target = f"esqueci|{email}"
    if security.too_many_failures(target):
        return
    security.add_failure(target)
    user = db.scalar(select(User).where(User.email == email))
    if not user or not user.active:
        return
    token = secrets.token_urlsafe(32)
    db.execute(delete(PasswordReset).where(PasswordReset.user_id == user.id))
    db.add(PasswordReset(token_hash=security.token_hash(token), user_id=user.id,
                         expires_at=now() + timedelta(minutes=RESET_MINUTES)))
    security.audit(db, user, "senha_pedida", user.email)
    mailer.queue(db, user.email, "reset", {"saudacao": f"Olá, {user.name}.", "minutos": str(RESET_MINUTES)},
                 f"/#redefinir={token}", restricted=False)
    db.commit()


@router.post("/reset", status_code=204)
def reset(data: ResetIn, request: Request, db: Session = Depends(get_db)):
    key = _limit(request, "redefinir")
    saved = db.get(PasswordReset, security.token_hash(data.token))
    user = db.get(User, saved.user_id) if saved and saved.expires_at > now() else None
    if not user or not user.active:
        security.add_failure(key)
        raise HTTPException(400, "Link inválido ou expirado. Peça outro.")
    user.password_hash = security.hash_password(data.password)
    db.execute(delete(PasswordReset).where(PasswordReset.user_id == user.id))
    db.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
    security.audit(db, user, "senha_redefinida", user.email)
    db.commit()
