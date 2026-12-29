"""Login pelo portao do BIHoster. Ligado so quando BIHOSTER_IDENTITY_KEY esta definida.

O portao manda `X-BH-Identity`: os dados da pessoa assinados com uma chave que so o BIHoster e este servico conhecem.
Os outros servicos dividem a mesma rede e poderiam chamar aqui direto, entao cabecalho sem assinatura valida nao vale nada."""

import base64
import hashlib
import hmac
import json
import os
import re
import time
from zoneinfo import available_timezones

import httpx

HEADER = "x-bh-identity"
# Folga para relogios um pouco diferentes
CLOCK_SKEW = 30


def key() -> str:
    return os.environ.get("BIHOSTER_IDENTITY_KEY", "").strip()


def enabled() -> bool:
    return bool(key())


def portal() -> str | None:
    """Endereco do BIHoster, para onde vai quem clica em Sair."""
    return (os.environ.get("BIHOSTER_PORTAL_URL", "").strip().rstrip("/") or None) if enabled() else None


class PortalError(Exception):
    """Falha ao falar com o portal, com mensagem segura para mostrar na tela."""


def _mail_call(suffix: str, payload: dict) -> httpx.Response:
    """Pedido assinado para o envio de e-mail do portal. O "mail." separa esta assinatura da de identidade."""
    address = portal()
    if not address:
        raise PortalError("O endere\u00e7o do portal n\u00e3o foi informado a este servi\u00e7o")
    # O nome com que o portal instala este servico
    slug = os.environ.get("BIHOSTER_SERVICE_SLUG", "").strip() or "taskhoster"
    body = json.dumps(payload).encode()
    timestamp = str(int(time.time()))
    digest = hmac.new(key().encode(), f"mail.{slug}.{timestamp}.".encode() + body, hashlib.sha256).digest()
    headers = {"content-type": "application/json", "x-bh-timestamp": timestamp,
               "x-bh-signature": base64.urlsafe_b64encode(digest).decode().rstrip("=")}
    try:
        response = httpx.post(f"{address}/api/service-mail/{slug}{suffix}", content=body, headers=headers, timeout=60)
    except httpx.HTTPError:
        raise PortalError("N\u00e3o foi poss\u00edvel falar com o portal") from None
    if response.status_code >= 400:
        detail = None
        try:
            detail = response.json().get("detail")
        except (ValueError, AttributeError):
            pass
        if response.status_code == 404:
            detail = "O portal ainda n\u00e3o envia e-mails deste servi\u00e7o. Atualize o BIHoster."
        raise PortalError(detail if isinstance(detail, str) else "O portal recusou o envio")
    return response


def send_mail(to: str, subject: str, text: str, page: str) -> None:
    _mail_call("", {"to": to, "subject": subject, "text": text, "html": page})


def mail_configured() -> bool:
    try:
        return _mail_call("/status", {}).json().get("configured") is True
    except (PortalError, ValueError, AttributeError):
        return False


def _decode(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _apps(items) -> list[dict]:
    """Os outros servicos da pessoa. BIHoster antigo nao manda a lista, e item estranho fica de fora."""
    found = []
    for item in items if isinstance(items, list) else []:
        if isinstance(item, dict) and str(item.get("url", "")).startswith("https://"):
            found.append({"name": str(item.get("name", ""))[:80], "url": str(item["url"])[:300],
                          "icon": str(item.get("icon") or "")[:40], "tab": item.get("tab") is not False})
    return found[:20]


def person_name(name: str) -> str:
    """Mesma escrita do BIHoster: primeira letra maiuscula, e da, de, do e "e" minusculas no meio do nome."""
    words = []
    for index, word in enumerate(name.lower().split()):
        if index and word in ("da", "das", "de", "do", "dos", "e"):
            words.append(word)
        else:
            words.append(re.sub(r"(^|[-'\u2019])([^\W\d_])", lambda m: m.group(1) + m.group(2).upper(), word))
    return " ".join(words)


def _picture(value) -> str | None:
    return value if isinstance(value, str) and value.startswith("https://") and len(value) <= 500 else None


def _account(value) -> dict | None:
    """Resumo da conta no portal. BIHoster antigo nao manda."""
    if not isinstance(value, dict):
        return None
    text = lambda key: value[key][:120] if isinstance(value.get(key), str) else None
    groups = value.get("groups") if isinstance(value.get("groups"), list) else []
    return {"google": value.get("google") is True, "member_since": text("member_since"), "last_login": text("last_login"),
            "groups": [str(name)[:80] for name in groups][:20], "google_domain": text("google_domain"),
            "google_workspace": value.get("google_workspace") is True, "locale": text("locale")}


def _brand(value) -> dict | None:
    """Nome, cores, logo e fuso do portal. So entra o que vier bem formado."""
    if not isinstance(value, dict):
        return None
    name = str(value.get("name") or "").strip()[:60]
    color = lambda key: value[key] if re.fullmatch(r"#[0-9a-fA-F]{6}", str(value.get(key))) else None
    zone = value.get("timezone")
    return {"company_name": name or None, "primary_color": color("primary"), "secondary_color": color("secondary"),
            "timezone": zone if zone in available_timezones() else None,
            "portal_logo": _picture(value.get("logo")), "portal_favicon": _picture(value.get("favicon"))}


def read(value: str | None) -> dict | None:
    """Os dados da pessoa, ou None para qualquer problema: sem chave, assinatura errada, vencido ou mal formado."""
    if not enabled() or not value or value.count(".") != 1:
        return None
    body, signature = value.split(".")
    expected = hmac.new(key().encode(), body.encode(), hashlib.sha256).digest()
    try:
        if not hmac.compare_digest(_decode(signature), expected):
            return None
        data = json.loads(_decode(body))
        if data["exp"] + CLOCK_SKEW < time.time() or "@" not in data["email"]:
            return None
        return {"email": str(data["email"]).strip().lower()[:254], "name": person_name(str(data["name"]))[:120],
                "admin": data["admin"] is True, "apps": _apps(data.get("apps")),
                "picture": _picture(data.get("picture")),
                "account": _account(data.get("account")),
                "brand": _brand(data.get("brand"))}
    except (ValueError, KeyError, TypeError):
        return None
