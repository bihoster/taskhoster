"""Endereco e esquema reais do pedido quando ha um proxy na frente."""

import os

from fastapi import Request

# So ligar quando ha um proxy que sempre define estes cabecalhos; sem proxy, qualquer um os forja
TRUST_PROXY_HEADERS = os.environ.get("TRUST_PROXY_HEADERS", "").lower() == "true"


def scheme(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-proto") if TRUST_PROXY_HEADERS else None
    return forwarded.split(",")[0].strip() if forwarded else request.url.scheme


def client_ip(request: Request) -> str:
    """Usado nos limites de tentativas. O ultimo da lista e o que o proxy acrescentou."""
    forwarded = request.headers.get("x-forwarded-for") if TRUST_PROXY_HEADERS else None
    if forwarded:
        return forwarded.split(",")[-1].strip()
    return request.client.host if request.client else ""
