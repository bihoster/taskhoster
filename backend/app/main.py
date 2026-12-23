from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.appearance import router as appearance_router
from app.attachments import router as attachments_router
from app.audit_log import router as audit_router
from app.account import router as account_router
from app.comments import router as comments_router
from app.db import DATA_DIR, init_db
from app.permissions import router as permissions_router
from app.notifications import router as notifications_router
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
app.include_router(router)
app.include_router(workspaces_router)
app.include_router(projects_router)
app.include_router(attachments_router)
app.include_router(comments_router)
app.include_router(notifications_router)
app.include_router(audit_router)
app.include_router(account_router)
app.include_router(search_router)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
