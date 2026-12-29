import threading

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app import access, bihoster, proxy, security
from app.db import get_db
from app.membership import areas_of, sees_everyone
from app.models import LoginSession, Membership, User
from app.schemas import Credentials, NewUser, UserOut, UserPatch
from app.workspaces import create_workspace

router = APIRouter(prefix="/api")
# Impede que dois pedidos ao mesmo tempo criem dois primeiros administradores
_setup_lock = threading.Lock()


def _has_users(db: Session) -> bool:
    return db.scalar(select(func.count(User.id))) > 0


def _create(db: Session, data: NewUser, is_admin: bool) -> User:
    if db.scalar(select(User).where(User.email == data.email)):
        raise HTTPException(409, "Já existe uma pessoa com este e-mail")
    user = User(email=data.email, name=data.name.strip(), is_admin=is_admin,
                password_hash=security.hash_password(data.password))
    db.add(user)
    db.flush()
    return user


@router.get("/pictures")
def pictures(user: User = Depends(security.current_user), db: Session = Depends(get_db)) -> dict[str, str]:
    """Foto por nome, so de quem divide alguma area com a pessoa. Nome repetido fica sem foto, para nao trocar rostos."""
    near = select(Membership.user_id).where(Membership.workspace_id.in_(areas_of(user.id)))
    query = select(User) if sees_everyone(db, user.id) else select(User).where((User.id == user.id) | User.id.in_(near))
    people = db.scalars(query).all()
    names = [person.name for person in people]
    return {p.name: p.picture_url for p in people if p.picture_url and names.count(p.name) == 1}


@router.get("/portal-account")
def portal_account(request: Request, user: User = Depends(security.current_user)) -> dict | None:
    """O resumo da conta que vem na identidade, para a tela Minha conta ficar igual a do portal."""
    identity = bihoster.read(request.headers.get(bihoster.HEADER))
    return identity["account"] if identity else None


@router.get("/apps")
def my_apps(request: Request, user: User = Depends(security.current_user)) -> list[dict]:
    """Os outros servicos do portal que a pessoa abre, para o menu de modulos. Fora do BIHoster nao ha nenhum."""
    identity = bihoster.read(request.headers.get(bihoster.HEADER))
    return identity["apps"] if identity else []


@router.get("/auth/setup")
def setup_needed(db: Session = Depends(get_db)) -> dict[str, bool | str | None]:
    # Pelo BIHoster nao ha primeiro administrador a criar aqui
    if bihoster.enabled():
        return {"needed": False, "bihoster": True, "portal": bihoster.portal()}
    return {"needed": not _has_users(db)}


@router.post("/auth/setup", response_model=UserOut, status_code=201)
def setup(data: NewUser, request: Request, response: Response, db: Session = Depends(get_db)):
    with _setup_lock:
        if _has_users(db):
            raise HTTPException(409, "O primeiro administrador já existe")
        user = _create(db, data, is_admin=True)
        security.audit(db, user, "admin_criado", user.email)
        create_workspace(db, "Geral", user)
        security.start_session(db, user, request, response)
        db.commit()
    return user


@router.post("/auth/login", response_model=UserOut)
def login(data: Credentials, request: Request, response: Response, db: Session = Depends(get_db)):
    key = f"{proxy.client_ip(request)}|{data.email}"
    if security.too_many_failures(key):
        raise HTTPException(429, "Muitas tentativas. Espere alguns minutos.")
    user = db.scalar(select(User).where(User.email == data.email))
    if not user or not user.active or not security.check_password(data.password, user.password_hash):
        security.add_failure(key)
        security.audit(db, None, "entrada_recusada", data.email, email=data.email)
        db.commit()
        raise HTTPException(401, "E-mail ou senha incorretos")
    security.clear_failures(key)
    security.audit(db, user, "entrou")
    security.start_session(db, user, request, response)
    db.commit()
    return user


@router.post("/auth/logout", status_code=204)
def logout(request: Request, response: Response, user: User = Depends(security.current_user),
           db: Session = Depends(get_db)):
    token = request.cookies[security.COOKIE]
    db.execute(delete(LoginSession).where(LoginSession.token_hash == security.token_hash(token)))
    security.audit(db, user, "saiu")
    db.commit()
    response.delete_cookie(security.COOKIE)


@router.get("/auth/me", response_model=UserOut)
def me(user: User = Depends(security.current_user)):
    return user


def user_manager(user: User = Depends(security.current_user), db: Session = Depends(get_db)) -> User:
    access.require(db, user, "usuarios.gerenciar")
    return user


@router.get("/users", response_model=list[UserOut])
def list_users(_: User = Depends(user_manager), db: Session = Depends(get_db)):
    return db.scalars(select(User).order_by(User.name)).all()


@router.post("/users", response_model=UserOut, status_code=201)
def create_user(data: NewUser, admin: User = Depends(user_manager), db: Session = Depends(get_db)):
    user = _create(db, data, is_admin=False)
    security.audit(db, admin, "pessoa_criada", user.email)
    db.commit()
    return user


@router.patch("/users/{user_id}", response_model=UserOut)
def set_active(user_id: int, data: UserPatch, admin: User = Depends(user_manager),
               db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "Pessoa não encontrada")
    if user.is_admin and not admin.is_admin:
        raise HTTPException(403, "Só um administrador mexe em um administrador")
    if user.id == admin.id:
        raise HTTPException(400, "Você não pode desativar a própria conta")
    if user.active != data.active:
        user.active = data.active
        if not data.active:
            db.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
        security.audit(db, admin, "pessoa_reativada" if data.active else "pessoa_desativada", user.email,
                       undo={"type": "active", "user_id": user.id, "after": data.active})
        db.commit()
    return user
