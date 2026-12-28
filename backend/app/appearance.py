"""Dados e marca da instalacao. A leitura e publica porque a tela de login ja usa a marca."""

import json
import re
import uuid
from zoneinfo import ZoneInfo, available_timezones

from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException, UploadFile
from email_validator import EmailNotValidError, validate_email
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app import access, bihoster, security
from app import db as database
from app.db import get_db
from app.models import Appearance, User

router = APIRouter(prefix="/api/appearance")
DEFAULT_TIMEZONE = "America/Sao_Paulo"
MAX_BYTES = 5 * 1024 * 1024
# Reconhece a imagem pelo conteudo, nao pelo nome. SVG fica de fora porque pode carregar script.
SIGNATURES = {b"\x89PNG\r\n\x1a\n": "png", b"\xff\xd8\xff": "jpg", b"\x00\x00\x01\x00": "ico"}
MEDIA = {"png": "image/png", "jpg": "image/jpeg", "ico": "image/x-icon"}
# nome na rota: (coluna, nome na auditoria)
IMAGES = {"logo": ("logo", "o logo"), "favicon": ("favicon", "o favicon"),
          "login-image": ("login_image", "a imagem da tela de login")}
SCREENS = {"not_found": "Página não encontrada", "error": "Algo deu errado", "no_access": "Sem acesso a nenhuma área"}
TEXT_LIMITS = {"title": 80, "message": 300, "button": 40}
TEXT_KEYS = {f"{screen}_{part}": limit for screen in SCREENS for part, limit in TEXT_LIMITS.items()}
LABELS = {"company_name": "nome", "primary_color": "cor primária", "secondary_color": "cor secundária",
          "site_url": "endereço do site", "support_email": "e-mail de suporte", "timezone": "fuso horário",
          "force_https": "redirecionar para HTTPS", "login_layout": "layout da tela de login",
          "allow_registration": "criação de conta", "google_enabled": "login com Google",
          "google_client_id": "Client ID do Google", "google_domains": "domínios do Google"}
# Decidem quem consegue entrar. So o administrador mexe: quem trocasse o Client ID poderia entrar como outra pessoa,
# e quem trocasse o endereco do site receberia os links de redefinicao de senha.
AUTH_FIELDS = {"site_url", "allow_registration", "google_enabled", "google_client_id", "google_domains"}


class AppearanceIn(BaseModel):
    company_name: str | None = Field(default=None, min_length=1, max_length=60)
    primary_color: str | None = Field(default=None, pattern="^#[0-9a-fA-F]{6}$")
    secondary_color: str | None = Field(default=None, pattern="^#[0-9a-fA-F]{6}$")

    # Texto vazio limpa o campo
    site_url: str | None = Field(default=None, max_length=254)
    support_email: str | None = Field(default=None, max_length=254)
    timezone: str | None = None
    force_https: bool | None = None
    login_layout: Literal["centered", "split"] | None = None
    allow_registration: bool | None = None
    google_enabled: bool | None = None
    google_client_id: str | None = Field(default=None, max_length=200)
    google_domains: str | None = Field(default=None, max_length=500)
    # So os textos enviados mudam; vazio volta ao padrao
    texts: dict[str, str] | None = None

    @field_validator("texts")
    @classmethod
    def screen_texts(cls, value):
        for key, text in (value or {}).items():
            if key not in TEXT_KEYS or len(text.strip()) > TEXT_KEYS[key]:
                raise ValueError(f"texto inválido ou longo demais: {key}")
        return value

    @field_validator("company_name", "site_url", "support_email", "google_client_id", "google_domains", mode="before")
    @classmethod
    def trim(cls, value):
        return value.strip() if isinstance(value, str) else value

    @field_validator("site_url")
    @classmethod
    def web_address(cls, value):
        if value and not re.fullmatch(r"https?://[^\s/]+(/\S*)?", value):
            raise ValueError("o endereço precisa começar com http:// ou https://")
        return value

    @field_validator("support_email")
    @classmethod
    def email(cls, value):
        if value:
            try:
                validate_email(value, check_deliverability=False)
            except EmailNotValidError:
                raise ValueError("e-mail inválido") from None
        return value

    @field_validator("timezone")
    @classmethod
    def known_zone(cls, value):
        if value is not None and value not in available_timezones():
            raise ValueError("fuso horário desconhecido")
        return value


def manager(user: User = Depends(security.current_user), db: Session = Depends(get_db)) -> User:
    access.require(db, user, "sistema.administrar")
    return user


def _row(db: Session) -> Appearance:
    return db.get(Appearance, 1) or Appearance(id=1, company_name="task", primary_color="#1E3A6B",
                                               secondary_color="#5B9BD5")


def _out(row: Appearance) -> dict:
    return {"company_name": row.company_name, "primary_color": row.primary_color,
            "secondary_color": row.secondary_color,
            "logo_url": (row.portal_logo if bihoster.enabled() else None) or (f"/api/appearance/files/{row.logo}" if row.logo else None),
            "favicon_url": (row.portal_favicon if bihoster.enabled() else None) or (f"/api/appearance/files/{row.favicon}" if row.favicon else None),
            "site_url": row.site_url, "support_email": row.support_email,
            "timezone": row.timezone or DEFAULT_TIMEZONE, "force_https": bool(row.force_https),
            "login_layout": row.login_layout or "centered",
            "login_image_url": f"/api/appearance/files/{row.login_image}" if row.login_image else None,
            "texts": json.loads(row.texts) if row.texts else {},
            "allow_registration": bool(row.allow_registration), "google_enabled": bool(row.google_enabled),
            "google_client_id": row.google_client_id, "google_domains": row.google_domains}


def follow_portal(db: Session, user: User, brand: dict | None) -> None:
    """A marca e a do BIHoster: fica gravada aqui para valer tambem nos e-mails e nos horarios."""
    if not brand:
        return
    row = _row(db)
    changes = {key: value for key, value in brand.items()
               if value != getattr(row, key) and (value is not None or key.startswith("portal_"))}
    if not changes:
        return
    for key, value in changes.items():
        setattr(row, key, value)
    db.add(row)
    security.audit(db, user, "configuracao_alterada", "Marca", detail="marca atualizada pelo BIHoster")
    db.commit()


def current(db: Session) -> dict:
    return _out(_row(db))


def zone_of(db: Session) -> tuple[str, ZoneInfo]:
    """Fuso escolhido em Administracao, usado nos horarios da auditoria."""
    name = _row(db).timezone or DEFAULT_TIMEZONE
    return name, ZoneInfo(name)


def _folder():
    folder = database.DATA_DIR / "appearance"
    folder.mkdir(parents=True, exist_ok=True)
    return folder


@router.get("")
def read(db: Session = Depends(get_db)):
    from app.signup import reset_available  # importa aqui para nao fechar um ciclo

    return _out(_row(db)) | {"password_reset": reset_available(db)}


@router.put("")
def change(data: AppearanceIn, user: User = Depends(manager), db: Session = Depends(get_db)):
    row = _row(db)
    changes = []
    sent = data.model_dump(exclude_none=True, include=AUTH_FIELDS)
    if not user.is_admin and any((None if v == "" else v) != _out(row)[k] for k, v in sent.items()):
        raise HTTPException(403, "Só um administrador muda a autenticação")
    if data.texts is not None:
        texts = _out(row)["texts"]
        merged = texts | {key: text.strip() for key, text in data.texts.items()}
        merged = {key: text for key, text in merged.items() if text}
        if merged != texts:
            changed = {name for screen, name in SCREENS.items() for key in data.texts
                       if key.startswith(screen) and merged.get(key) != texts.get(key)}
            changes.append(f'textos da tela: {", ".join(sorted(changed))}')
            row.texts = json.dumps(merged, ensure_ascii=False)
    for field, value in data.model_dump(exclude_none=True, exclude={"texts"}).items():
        value = None if value == "" else value
        if value != _out(row)[field]:
            shown = lambda v: "" if v is None else {True: "sim", False: "não"}.get(v, v) if isinstance(v, bool) else v
            changes.append(f'{LABELS[field]}: "{shown(_out(row)[field])}" para "{shown(value)}"')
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
    column, label = IMAGES[kind]
    return _replace(db, user, column, name, f"trocou {label}")


@router.delete("/{kind}")
def remove(kind: str, user: User = Depends(manager), db: Session = Depends(get_db)):
    if kind not in IMAGES:
        raise HTTPException(404, "Não encontrado")
    column, label = IMAGES[kind]
    if not getattr(_row(db), column):
        return _out(_row(db))
    return _replace(db, user, column, None, f"removeu {label}")


@router.get("/files/{name}")
def image(name: str, db: Session = Depends(get_db)):
    row = _row(db)
    path = _folder() / name
    # So sai o que esta em uso: o nome tem que bater com o logo ou o favicon atual
    if name not in (row.logo, row.favicon, row.login_image) or not path.is_file():
        raise HTTPException(404, "Imagem não encontrada")
    return FileResponse(path, media_type=MEDIA[path.suffix[1:]], headers={"X-Content-Type-Options": "nosniff"})
