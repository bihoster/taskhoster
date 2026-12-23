import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import RedirectResponse

from app.appearance import router as appearance_router
from app.attachments import router as attachments_router
from app.audit_log import router as audit_router
from app.account import router as account_router
from app.comments import router as comments_router
from app.db import DATA_DIR, get_db, init_db
from app.models import Appearance
from app.permissions import router as permissions_router
from app.notifications import router as notifications_router
from app.email_routes import router as email_router
from app.signup import router as signup_router
from app.search import router as search_router
from app.projects import router as projects_router
from app.routes import router
from app.workspaces import router as workspaces_router


@asynccontextmanager
async def lifespan(_: FastAPI):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    init_db()
    yield


app = FastAPI(title="taskhoster", lifespan=lifespan)
app.include_router(permissions_router)
app.include_router(appearance_router)
app.include_router(signup_router)
app.include_router(email_router)
app.include_router(router)
app.include_router(workspaces_router)
app.include_router(projects_router)
app.include_router(attachments_router)
app.include_router(comments_router)
app.include_router(notifications_router)
app.include_router(audit_router)
app.include_router(account_router)
app.include_router(search_router)


LOCAL_HOSTS = {"localhost", "127.0.0.1"}
# So ligar quando ha um proxy na frente que sempre define X-Forwarded-Proto; sem proxy, qualquer um forja o cabecalho
TRUST_PROXY_HEADERS = os.environ.get("TRUST_PROXY_HEADERS", "").lower() == "true"


def _is_force_https_enabled() -> bool:
    # Passa pela mesma dependencia das rotas, para os testes usarem o banco deles
    session = app.dependency_overrides.get(get_db, get_db)()
    try:
        row = next(session).get(Appearance, 1)
        return bool(row and row.force_https)
    finally:
        session.close()


def _request_scheme(request: Request) -> str:
    """Atras de um proxy que termina o TLS, o servidor so ve http; o esquema real vem no cabecalho."""
    forwarded = request.headers.get("x-forwarded-proto") if TRUST_PROXY_HEADERS else None
    return forwarded.split(",")[0].strip() if forwarded else request.url.scheme


@app.middleware("http")
async def force_https_redirect(request: Request, call_next):
    """So redireciona quando ligado em Administracao e o endereco nao e local, para nao quebrar o desenvolvimento."""
    host = request.url.hostname or ""
    # A checagem de saude fica de fora: quem monitora o servico pergunta por dentro, sem HTTPS
    if _request_scheme(request) == "http" and host not in LOCAL_HOSTS and request.url.path != "/api/health":
        if await run_in_threadpool(_is_force_https_enabled):
            return RedirectResponse(url=str(request.url.replace(scheme="https")), status_code=301)
    return await call_next(request)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
