"""Login pelo portao do BIHoster. Ligado so quando BIHOSTER_IDENTITY_KEY esta definida.

O portao manda `X-BH-Identity`: os dados da pessoa assinados com uma chave que so o BIHoster e este servico conhecem.
Os outros servicos dividem a mesma rede e poderiam chamar aqui direto, entao cabecalho sem assinatura valida nao vale nada."""

import base64
import hashlib
import hmac
import json
import os
import time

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
        return {"email": str(data["email"]).strip().lower()[:254], "name": str(data["name"]).strip()[:120],
                "admin": data["admin"] is True, "apps": _apps(data.get("apps"))}
    except (ValueError, KeyError, TypeError):
        return None
