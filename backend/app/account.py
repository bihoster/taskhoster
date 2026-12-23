"""Minha conta: a propria pessoa troca o nome e a senha. O e-mail identifica a conta e nao muda."""

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import delete
from sqlalchemy.orm import Session

from app import security
from app.db import get_db
from app.models import LoginSession, User
from app.schemas import NewName, NewPassword, UserOut

router = APIRouter(prefix="/api/auth")


@router.patch("/me", response_model=UserOut)
def rename(data: NewName, user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    if data.name != user.name:
        user.name = data.name
        security.audit(db, user, "nome_alterado", user.email)
        db.commit()
    return user


@router.post("/password", status_code=204)
def change_password(data: NewPassword, request: Request, user: User = Depends(security.current_user),
                    db: Session = Depends(get_db)):
    # Senha atual errada conta como tentativa de entrada, para nao dar para adivinhar por aqui
    key = f"{request.client.host if request.client else ''}|{user.email}"
    if security.too_many_failures(key):
        raise HTTPException(429, "Muitas tentativas. Espere alguns minutos.")
    if not security.check_password(data.current_password, user.password_hash):
        security.add_failure(key)
        raise HTTPException(400, "Senha atual incorreta")
    if data.new_password == data.current_password:
        raise HTTPException(400, "A nova senha deve ser diferente da atual")
    if len(data.new_password.encode()) > 72:
        raise HTTPException(400, "A nova senha é longa demais")
    security.clear_failures(key)
    user.password_hash = security.hash_password(data.new_password)
    # As outras sessoes caem; a atual continua
    current = security.token_hash(request.cookies[security.COOKIE])
    db.execute(delete(LoginSession).where(LoginSession.user_id == user.id, LoginSession.token_hash != current))
    security.audit(db, user, "senha_alterada", user.email)
    db.commit()
