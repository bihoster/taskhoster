"""Nome, cores, logo e favicon da instalacao. A leitura e publica porque a tela de login ja usa a marca."""

import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app import access, security
from app import db as database
from app.db import get_db
from app.models import Appearance, User

router = APIRouter(prefix="/api/appearance")
MAX_BYTES = 5 * 1024 * 1024
# Reconhece a imagem pelo conteudo, nao pelo nome. SVG fica de fora porque pode carregar script.
SIGNATURES = {b"\x89PNG\r\n\x1a\n": "png", b"\xff\xd8\xff": "jpg", b"\x00\x00\x01\x00": "ico"}
MEDIA = {"png": "image/png", "jpg": "image/jpeg", "ico": "image/x-icon"}
IMAGES = {"logo": "o logo", "favicon": "o favicon"}
LABELS = {"company_name": "nome", "primary_color": "cor primária", "secondary_color": "cor secundária"}


class AppearanceIn(BaseModel):
    company_name: str | None = Field(default=None, min_length=1, max_length=60)
    primary_color: str | None = Field(default=None, pattern="^#[0-9a-fA-F]{6}$")
    secondary_color: str | None = Field(default=None, pattern="^#[0-9a-fA-F]{6}$")

    @field_validator("company_name", mode="before")
    @classmethod
    def trim(cls, value):
        return value.strip() if isinstance(value, str) else value


def manager(user: User = Depends(security.current_user), db: Session = Depends(get_db)) -> User:
    access.require(db, user, "sistema.administrar")
    return user


def _row(db: Session) -> Appearance:
    return db.get(Appearance, 1) or Appearance(id=1, company_name="taskhoster", primary_color="#1E3A6B",
                                               secondary_color="#5B9BD5")


def _out(row: Appearance) -> dict:
    return {"company_name": row.company_name, "primary_color": row.primary_color,
            "secondary_color": row.secondary_color,
            "logo_url": f"/api/appearance/files/{row.logo}" if row.logo else None,
            "favicon_url": f"/api/appearance/files/{row.favicon}" if row.favicon else None}


def _folder():
    folder = database.DATA_DIR / "appearance"
    folder.mkdir(parents=True, exist_ok=True)
    return folder


@router.get("")
def read(db: Session = Depends(get_db)):
    return _out(_row(db))


@router.put("")
def change(data: AppearanceIn, user: User = Depends(manager), db: Session = Depends(get_db)):
    row = _row(db)
    changes = []
    for field, value in data.model_dump(exclude_none=True).items():
        if value != getattr(row, field):
            changes.append(f'{LABELS[field]}: "{getattr(row, field)}" para "{value}"')
            setattr(row, field, value)
    if changes:
        db.add(row)
        security.audit(db, user, "configuracao_alterada", "Marca", detail="; ".join(changes))
        db.commit()
    return _out(row)


def _replace(db: Session, user: User, kind: str, name: str | None, detail: str) -> dict:
    row = _row(db)
    old = getattr(row, kind)
    setattr(row, kind, name)
    db.add(row)
    security.audit(db, user, "configuracao_alterada", "Marca", detail=detail)
    db.commit()
    if old:
        (_folder() / old).unlink(missing_ok=True)
    return _out(row)


@router.post("/{kind}")
def upload(kind: str, file: UploadFile, x_taskhoster: str | None = Header(default=None),
           user: User = Depends(manager), db: Session = Depends(get_db)):
    if x_taskhoster is None:
        raise HTTPException(400, "Envio recusado")
    if kind not in IMAGES:
        raise HTTPException(404, "Não encontrado")
    content = file.file.read(MAX_BYTES + 1)
    if len(content) > MAX_BYTES:
        raise HTTPException(413, "A imagem passa de 5 MB")
    extension = next((ext for start, ext in SIGNATURES.items() if content.startswith(start)), None)
    if not extension:
        raise HTTPException(400, "Envie uma imagem PNG, JPG ou ICO")
    name = f"{uuid.uuid4().hex}.{extension}"
    (_folder() / name).write_bytes(content)
    return _replace(db, user, kind, name, f"trocou {IMAGES[kind]}")


@router.delete("/{kind}")
def remove(kind: str, user: User = Depends(manager), db: Session = Depends(get_db)):
    if kind not in IMAGES:
        raise HTTPException(404, "Não encontrado")
    if not getattr(_row(db), kind):
        return _out(_row(db))
    return _replace(db, user, kind, None, f"removeu {IMAGES[kind]}")


@router.get("/files/{name}")
def image(name: str, db: Session = Depends(get_db)):
    row = _row(db)
    path = _folder() / name
    # So sai o que esta em uso: o nome tem que bater com o logo ou o favicon atual
    if name not in (row.logo, row.favicon) or not path.is_file():
        raise HTTPException(404, "Imagem não encontrada")
    return FileResponse(path, media_type=MEDIA[path.suffix[1:]], headers={"X-Content-Type-Options": "nosniff"})
