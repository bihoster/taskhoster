"""Administracao > E-mail. So o administrador: quem troca o servidor passa a receber os links de redefinicao de senha."""

import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, UploadFile
from pydantic import BaseModel, EmailStr, Field, field_validator
from typing import Literal

from sqlalchemy.orm import Session

from app import db as database
from app import bihoster, mail_templates, mailer, security
from app.appearance import MAX_BYTES, MEDIA, SIGNATURES
from app.db import get_db
from app.models import EmailSettings, EmailTemplate, User

LABELS = {"host": "servidor", "port": "porta", "security": "segurança", "username": "usuário",
          "from_email": "e-mail de origem", "from_name": "nome do remetente", "allowed_domains": "domínios permitidos"}


def administrator(user: User = Depends(security.current_user)) -> User:
    if not user.is_admin:
        raise HTTPException(403, "Só um administrador cuida do e-mail")
    return user


router = APIRouter(prefix="/api/email", dependencies=[Depends(administrator)])


class SettingsIn(BaseModel):
    host: str | None = Field(default=None, max_length=200)
    port: int | None = Field(default=None, ge=1, le=65535)
    security: Literal["starttls", "ssl", "none"] | None = None
    username: str | None = Field(default=None, max_length=200)
    # Vazio apaga; ausente mantem a atual
    password: str | None = Field(default=None, max_length=300)
    from_email: EmailStr | Literal[""] | None = None
    from_name: str | None = Field(default=None, max_length=100)
    allowed_domains: str | None = Field(default=None, max_length=500)

    @field_validator("host", "username", "from_name", "allowed_domains", "from_email", mode="before")
    @classmethod
    def trim(cls, value):
        return value.strip() if isinstance(value, str) else value


class Recipient(BaseModel):
    to: EmailStr


class TextsIn(BaseModel):
    subject: str | None = None
    body: str | None = None
    button: str | None = None


class TextsTest(TextsIn):
    to: EmailStr


def _out(db: Session) -> dict:
    row = mailer.settings(db)
    values = {field: getattr(row, field) for field in LABELS}
    if bihoster.enabled():
        # O servidor daqui nao vale: o que a tela mostra e se o portal consegue enviar
        return dict.fromkeys(LABELS) | {"port": 587, "security": "starttls", "password_configured": False,
                                        "configured": bihoster.mail_configured(), "logo_url": None,
                                        "portal": bihoster.portal()}
    return values | {"port": row.port or 587, "security": row.security or "starttls",
                     "password_configured": bool(row.password), "configured": mailer.configured(row),
                     "logo_url": "/api/email/logo" if row.logo else None}


def _log(db: Session, user: User, detail: str, action: str = "configuracao_alterada") -> None:
    security.audit(db, user, action, "E-mail", detail=detail)
    db.commit()


def _own_server() -> None:
    if bihoster.enabled():
        raise HTTPException(400, "O envio de e-mail \u00e9 configurado no BIHoster")


@router.get("")
def read(db: Session = Depends(get_db)):
    return _out(db)


@router.put("")
def change(data: SettingsIn, user: User = Depends(administrator), db: Session = Depends(get_db)):
    _own_server()
    row = mailer.settings(db)
    changed = []
    sent = data.model_dump(exclude_unset=True)
    password = sent.pop("password", None)
    for field, value in sent.items():
        value = None if value == "" else value
        if value != getattr(row, field):
            setattr(row, field, value)
            changed.append(LABELS[field])
    if password is not None:
        row.password = mailer.encrypt(password) if password else None
        changed.append("senha")
    if row.security == "none" and (row.username or row.password):
        raise HTTPException(400, "Para usar usuário e senha escolha STARTTLS ou SSL: sem segurança eles viajam em texto claro")
    if changed:
        db.add(row)
        # So os nomes dos campos, nunca os valores
        _log(db, user, f"alterou: {', '.join(changed)}")
    return _out(db)


def _deliver(db: Session, user: User, to: str, content: dict) -> None:
    # Cada envio conta, para o botao de teste nao virar ferramenta de disparo
    key = f"teste|{user.id}"
    if security.too_many_failures(key):
        raise HTTPException(429, "Muitos testes seguidos. Espere alguns minutos.")
    security.add_failure(key)
    row = mailer.settings(db)
    if not mailer.configured(row):
        raise HTTPException(400, "Salve o servidor e o e-mail de origem antes de testar")
    if not mailer.domain_allowed(row, to):
        raise HTTPException(400, "Esse e-mail está fora dos domínios permitidos")
    try:
        mailer.send(mailer.server_of(row), to, content)
    except mailer.EmailError as error:
        raise HTTPException(502, str(error)) from None
    _log(db, user, "1 destinatário", "email_teste")


@router.post("/test", status_code=204)
def test(data: Recipient, user: User = Depends(administrator), db: Session = Depends(get_db)):
    _deliver(db, user, data.to, mailer.compose(db, "test", {}, None))


def _swap_logo(db: Session, user: User, name: str | None, detail: str) -> dict:
    row = mailer.settings(db)
    old, row.logo = row.logo, name
    db.add(row)
    _log(db, user, detail)
    if old:
        (database.DATA_DIR / "appearance" / old).unlink(missing_ok=True)
    return _out(db)


@router.get("/logo")
def logo(db: Session = Depends(get_db)):
    from fastapi.responses import FileResponse

    name = mailer.settings(db).logo
    path = database.DATA_DIR / "appearance" / name if name else None
    if not path or not path.is_file():
        raise HTTPException(404, "Imagem não encontrada")
    return FileResponse(path, media_type=MEDIA[path.suffix[1:]], headers={"X-Content-Type-Options": "nosniff"})


@router.post("/logo")
def upload(file: UploadFile, x_taskhoster: str | None = Header(default=None),
           user: User = Depends(administrator), db: Session = Depends(get_db)):
    _own_server()
    if x_taskhoster is None:
        raise HTTPException(400, "Envio recusado")
    content = file.file.read(MAX_BYTES + 1)
    if len(content) > MAX_BYTES:
        raise HTTPException(413, "A imagem passa de 5 MB")
    extension = next((ext for start, ext in SIGNATURES.items() if content.startswith(start)), None)
    if extension not in ("png", "jpg"):
        raise HTTPException(400, "Envie uma imagem PNG ou JPG")
    folder = database.DATA_DIR / "appearance"
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex}.{extension}"
    (folder / name).write_bytes(content)
    return _swap_logo(db, user, name, "trocou o logo dos e-mails")


@router.delete("/logo")
def remove(user: User = Depends(administrator), db: Session = Depends(get_db)):
    if not mailer.settings(db).logo:
        return _out(db)
    return _swap_logo(db, user, None, "removeu o logo dos e-mails")


def _template(db: Session, key: str) -> dict:
    default, saved = mail_templates.CATALOG[key], db.get(EmailTemplate, key)
    return {"key": key, "label": default["label"], "description": default["description"],
            "variables": [{"name": name, "label": label} for name, label, _ in default["variables"]],
            "has_button": default["button"] is not None, "customized": saved is not None,
            **{f"default_{part}": default[part] for part in ("subject", "body", "button")},
            **{part: getattr(saved, part) if saved else None for part in ("subject", "body", "button")}}


def _known(key: str, data: TextsIn | None = None) -> None:
    if key not in mail_templates.CATALOG:
        raise HTTPException(404, "Esse e-mail não existe")
    if data:
        try:
            mail_templates.validate(key, data.subject, data.body, data.button)
        except ValueError as error:
            raise HTTPException(400, str(error)) from None


def _sample(db: Session, key: str, data: TextsIn, preview: bool) -> dict:
    """O e-mail com dados de exemplo e o texto que esta sendo editado."""
    default = mail_templates.CATALOG[key]
    texts = {part: getattr(data, part) or default[part] for part in ("subject", "body", "button")}
    values = {name: sample for name, _, sample in default["variables"]}
    return mailer.compose(db, key, values, "https://exemplo.com" if default["button"] else None, texts, preview)


@router.get("/templates")
def templates(db: Session = Depends(get_db)):
    return [_template(db, key) for key in mail_templates.CATALOG]


@router.put("/templates/{key}")
def save_template(key: str, data: TextsIn, user: User = Depends(administrator), db: Session = Depends(get_db)):
    _known(key, data)
    row = db.get(EmailTemplate, key)
    if not any((data.subject, data.body, data.button)):
        if row:
            db.delete(row)
    else:
        row = row or EmailTemplate(key=key)
        row.subject, row.body, row.button = data.subject, data.body, data.button
        db.add(row)
    _log(db, user, f"texto do e-mail: {mail_templates.CATALOG[key]['label']}")
    return _template(db, key)


@router.post("/templates/{key}/preview")
def preview(key: str, data: TextsIn, db: Session = Depends(get_db)):
    _known(key, data)
    content = _sample(db, key, data, preview=True)
    return {"subject": content["subject"], "html": content["html"]}


@router.post("/templates/{key}/test", status_code=204)
def test_template(key: str, data: TextsTest, user: User = Depends(administrator), db: Session = Depends(get_db)):
    _known(key, data)
    _deliver(db, user, data.to, _sample(db, key, data, preview=False))
