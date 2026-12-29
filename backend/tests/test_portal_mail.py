"""E-mail sob o portal: o task monta a mensagem e o BIHoster envia. Nada sai para a rede."""

import base64
import hashlib
import hmac
import json

import httpx
import pytest

from app import bihoster, mailer
from tests.test_bihoster import KEY, signed


@pytest.fixture
def portal(monkeypatch):
    monkeypatch.setenv("BIHOSTER_IDENTITY_KEY", KEY)
    monkeypatch.setenv("BIHOSTER_PORTAL_URL", "https://bi.example.com/")
    calls, answer = [], {"status": 200, "json": {"configured": True}}

    def post(url, content, headers, timeout):
        calls.append((url, content, headers))
        return httpx.Response(answer["status"], json=answer["json"], request=httpx.Request("POST", url))

    monkeypatch.setattr(bihoster.httpx, "post", post)
    return calls, answer


def test_o_pedido_vai_assinado_para_o_portal(portal):
    calls, _ = portal
    mailer.send({"portal": True}, "ana@example.com", {"subject": "Oi", "text": "t", "html": "<p>t</p>", "logo": None})
    url, body, headers = calls[0]
    assert url == "https://bi.example.com/api/service-mail/taskhoster"
    assert json.loads(body)["to"] == "ana@example.com"
    message = f"mail.taskhoster.{headers['x-bh-timestamp']}.".encode() + body
    expected = base64.urlsafe_b64encode(hmac.new(KEY.encode(), message, hashlib.sha256).digest()).decode().rstrip("=")
    assert headers["x-bh-signature"] == expected


def test_recusa_do_portal_vira_erro_com_o_motivo(portal):
    _, answer = portal
    answer.update(status=409, json={"detail": "Sem servidor no portal"})
    with pytest.raises(mailer.EmailError, match="Sem servidor no portal"):
        mailer.send({"portal": True}, "ana@example.com", {"subject": "Oi", "text": "t", "html": "h", "logo": None})


def test_a_tela_mostra_o_portal_e_nao_deixa_configurar_aqui(client, portal):
    admin = signed() | {"X-Taskhoster": "1"}
    seen = client.get("/api/email", headers=admin).json()
    assert (seen["portal"], seen["configured"], seen["host"]) == ("https://bi.example.com", True, None)
    assert client.put("/api/email", json={"host": "smtp.example.com"}, headers=admin).status_code == 400
