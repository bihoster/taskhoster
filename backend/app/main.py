from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, RedirectResponse

from app import bihoster, proxy, web
from app.boards import router as boards_router
from app.folders import router as folders_router
from app.lifecycle import router as lifecycle_router
from app.time_routes import router as time_router, settings_router as work_time_router
from app.appearance import router as appearance_router
from app.attachments import router as attachments_router
from app.audit_log import router as audit_router
from app.account import router as account_router
from app.convert import router as convert_router
from app.comments import router as comments_router
from app.db import DATA_DIR, get_db, init_db
from app.models import Appearance
from app.permissions import router as permissions_router
from app.notifications import router as notifications_router
from app.email_routes import router as email_router
from app.signup import router as signup_router
from app.search import router as search_router
from app.reports import router as reports_router
from app.automations import router as automations_router
from app.sprints import router as sprints_router
from app.my_tasks import router as my_tasks_router
from app.projects import router as projects_router
from app.cards import router as cards_router
from app.relations import router as relations_router
from app.routes import router
from app.workspaces import router as workspaces_router


@asynccontextmanager
async def lifespan(_: FastAPI):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    init_db()
    yield


app = FastAPI(title="task", lifespan=lifespan)
app.include_router(permissions_router)
app.include_router(appearance_router)
app.include_router(signup_router)
app.include_router(email_router)
app.include_router(router)
app.include_router(workspaces_router)
app.include_router(projects_router)
app.include_router(cards_router)
app.include_router(relations_router)
app.include_router(attachments_router)
app.include_router(comments_router)
app.include_router(notifications_router)
app.include_router(audit_router)
app.include_router(account_router)
app.include_router(search_router)
app.include_router(reports_router)
app.include_router(automations_router)
app.include_router(boards_router)
app.include_router(convert_router)
app.include_router(folders_router)
app.include_router(lifecycle_router)
app.include_router(time_router)
app.include_router(work_time_router)
app.include_router(sprints_router)
app.include_router(my_tasks_router)


LOCAL_HOSTS = {"localhost", "127.0.0.1"}
def _is_force_https_enabled() -> bool:
    # Passa pela mesma dependencia das rotas, para os testes usarem o banco deles
    session = app.dependency_overrides.get(get_db, get_db)()
    try:
        row = next(session).get(Appearance, 1)
        return bool(row and row.force_https)
    finally:
        session.close()


# No modo BIHoster a conta vem do portao: nada de senha, cadastro proprio ou Google
PASSWORD_PATHS = tuple(f"/api/auth/{name}" for name in ("setup", "login", "logout", "register", "google", "forgot", "reset", "password"))


@app.middleware("http")
async def block_password_login(request: Request, call_next):
    if request.method != "GET" and bihoster.enabled() and request.url.path.rstrip("/") in PASSWORD_PATHS:
        return JSONResponse({"detail": "Entre pelo BIHoster"}, status_code=403)
    return await call_next(request)


@app.middleware("http")
async def force_https_redirect(request: Request, call_next):
    """So redireciona quando ligado em Administracao e o endereco nao e local, para nao quebrar o desenvolvimento."""
    host = request.url.hostname or ""
    # A checagem de saude fica de fora: quem monitora o servico pergunta por dentro, sem HTTPS
    if proxy.scheme(request) == "http" and host not in LOCAL_HOSTS and request.url.path != "/api/health":
        if await run_in_threadpool(_is_force_https_enabled):
            return RedirectResponse(url=str(request.url.replace(scheme="https")), status_code=301)
    return await call_next(request)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


# Por ultimo: pega todo endereco que nao e da API
web.mount(app)
