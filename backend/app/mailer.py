"""Envio de e-mail por SMTP e a fila que so sai depois que a transacao e gravada."""

import base64
import logging
import os
import smtplib
import ssl
import threading
from email.message import EmailMessage
from email.utils import formataddr

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import event
from sqlalchemy.orm import Session

from app import bihoster, db as database
from app import mail_templates
from app.appearance import MEDIA, current
from app.models import EmailSettings, EmailTemplate

logger = logging.getLogger(__name__)
TIMEOUT = 30


class EmailError(Exception):
    """Falha com mensagem segura para mostrar na tela (sem senha)."""


def _fernet() -> Fernet:
    """A chave que cifra a senha do SMTP fica junto dos dados e e criada no primeiro uso."""
    path = database.DATA_DIR / "secret.key"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as file:
            file.write(Fernet.generate_key())
    return Fernet(path.read_bytes())


def encrypt(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode()


def settings(db: Session) -> EmailSettings:
    return db.get(EmailSettings, 1) or EmailSettings(id=1, port=587, security="starttls")


def configured(row: EmailSettings) -> bool:
    # Sob o portal quem sabe do servidor e ele: sem SMTP la, o envio falha e fica no registro
    if bihoster.enabled():
        return True
    return bool(row.host and row.from_email)


def domain_allowed(row: EmailSettings, address: str) -> bool:
    # Sob o portal a regra e dele: so recebe quem tem conta
    if bihoster.enabled():
        return True
    domains = [d.strip().lower() for d in (row.allowed_domains or "").split(",") if d.strip()]
    return not domains or address.rsplit("@", 1)[-1].lower() in domains


def texts_of(db: Session, key: str) -> dict:
    """O texto do administrador onde ele escreveu; o padrao no resto."""
    saved, default = db.get(EmailTemplate, key), mail_templates.CATALOG[key]
    return {part: (getattr(saved, part) if saved else None) or default[part] for part in ("subject", "body", "button")}


def _logo(db: Session, row: EmailSettings) -> tuple[bytes, str] | None:
    brand_url = current(db)["logo_url"]
    name = row.logo or (brand_url.rsplit("/", 1)[-1] if brand_url else None)
    path = database.DATA_DIR / "appearance" / name if name else None
    if not path or not path.is_file() or path.suffix[1:] not in ("png", "jpg"):
        return None
    return path.read_bytes(), MEDIA[path.suffix[1:]]


def compose(db: Session, key: str, values: dict[str, str], link: str | None, texts: dict | None = None,
            preview: bool = False) -> dict:
    brand = current(db)
    logo = _logo(db, settings(db))
    source = None
    if logo:
        source = f"data:{logo[1]};base64,{base64.b64encode(logo[0]).decode()}" if preview else "cid:logo"
    elif bihoster.enabled() and not preview:
        source = "cid:logo"  # o portal anexa o logo dele
    subject, plain, page = mail_templates.render(
        texts or texts_of(db, key), values | {"empresa": brand["company_name"]}, brand["company_name"],
        brand["primary_color"], link, source)
    return {"subject": subject, "text": plain, "html": page, "logo": None if preview else logo}


def server_of(row: EmailSettings) -> dict:
    if bihoster.enabled():
        return {"portal": True}
    try:
        password = _fernet().decrypt(row.password.encode()).decode() if row.password else None
    except InvalidToken:
        raise EmailError("A senha salva não pôde ser lida. Digite a senha de novo.") from None
    return {"host": row.host, "port": row.port or 587, "security": row.security or "starttls",
            "username": row.username, "password": password, "from_email": row.from_email, "from_name": row.from_name}


def send(server: dict, to: str, content: dict) -> None:
    if server.get("portal"):
        try:
            bihoster.send_mail(to, content["subject"], content["text"], content["html"])
        except bihoster.PortalError as error:
            raise EmailError(str(error)) from None
        return
    message = EmailMessage()
    message["From"] = formataddr((" ".join((server["from_name"] or "").split()), server["from_email"]))
    message["To"] = to
    message["Subject"] = content["subject"]
    message.set_content(content["text"])
    message.add_alternative(content["html"], subtype="html")
    if content["logo"]:
        data, media = content["logo"]
        message.get_body(preferencelist=("html",)).add_related(data, *media.split("/"), cid="<logo>")

    context = ssl.create_default_context()
    try:
        connect = smtplib.SMTP_SSL if server["security"] == "ssl" else smtplib.SMTP
        extra = {"context": context} if server["security"] == "ssl" else {}
        with connect(server["host"], server["port"], timeout=TIMEOUT, **extra) as smtp:
            if server["security"] == "starttls":
                smtp.starttls(context=context)
            if server["username"]:
                smtp.login(server["username"], server["password"] or "")
            smtp.send_message(message)
    except smtplib.SMTPAuthenticationError as error:
        raise EmailError(f"O servidor recusou o usuário ou a senha ({error.smtp_code}). No Google, use uma senha de app.") from None
    except ssl.SSLError:
        raise EmailError("Falha na conexão segura (TLS). Confira o tipo de segurança e a porta.") from None
    except (smtplib.SMTPException, OSError) as error:
        logger.warning("SMTP: %s", type(error).__name__)
        raise EmailError(f"Não foi possível enviar por {server['host']}:{server['port']}. Confira o servidor, "
                         "a porta, a segurança e o e-mail de origem.") from None


def _send_all(batch: list) -> None:
    for server, to, content in batch:
        try:
            send(server, to, content)
        except Exception as error:  # um aviso que falha nao pode derrubar os outros
            logger.warning("E-mail não enviado: %s", error)


def dispatch(batch: list) -> None:
    """Fora do pedido, para quem usa o sistema nao esperar o servidor de e-mail."""
    threading.Thread(target=_send_all, args=(batch,), daemon=True).start()


def queue(db: Session, to: str, key: str, values: dict[str, str], path: str = "", restricted: bool = True) -> None:
    """Entra na fila da transacao. `restricted` aplica a lista de dominios que podem receber."""
    row = settings(db)
    if not configured(row) or (restricted and not domain_allowed(row, to)):
        return
    base = (current(db)["site_url"] or "").rstrip("/")
    try:
        item = (server_of(row), to, compose(db, key, values, base + path if base else None))
    except EmailError as error:
        logger.warning("E-mail não enviado: %s", error)
        return
    db.info.setdefault("mail", []).append(item)


@event.listens_for(Session, "after_commit")
def _after_commit(session: Session) -> None:
    batch = session.info.pop("mail", None)
    if batch:
        dispatch(batch)


@event.listens_for(Session, "after_rollback")
def _after_rollback(session: Session) -> None:
    session.info.pop("mail", None)
