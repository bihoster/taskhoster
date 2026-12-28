import base64
import hashlib
import hmac
import json
import time

import pytest

KEY = "chave-de-teste-do-servico-taskhoster-0123"


def signed(email="ana@example.com", name="Ana", admin=True, key=KEY, exp=None):
    encode = lambda raw: base64.urlsafe_b64encode(raw).decode().rstrip("=")
    body = encode(json.dumps({"email": email, "name": name, "admin": admin, "exp": exp or time.time() + 60}).encode())
    return {"X-BH-Identity": f"{body}.{encode(hmac.new(key.encode(), body.encode(), hashlib.sha256).digest())}"}


@pytest.fixture(autouse=True)
def _mode(monkeypatch):
    monkeypatch.setenv("BIHOSTER_IDENTITY_KEY", KEY)
    monkeypatch.setenv("BIHOSTER_PORTAL_URL", "https://bi.example.com/")


def test_primeira_entrada_cria_a_conta_e_a_area(client):
    me = client.get("/api/auth/me", headers=signed("Ana@Example.com")).json()
    assert (me["email"], me["is_admin"], me["portal"]) == ("ana@example.com", True, "https://bi.example.com")
    assert [w["name"] for w in client.get("/api/workspaces", headers=signed()).json()] == ["Geral"]
    assert client.get("/api/auth/me", headers=signed()).json()["id"] == me["id"]


def test_o_bihoster_diz_quem_e_administrador(client):
    client.get("/api/auth/me", headers=signed())
    other = signed("beto@example.com", "Beto", admin=False)
    assert client.get("/api/auth/me", headers=other).json()["is_admin"] is False
    assert client.get("/api/auth/me", headers=signed(admin=False)).json()["is_admin"] is False


@pytest.mark.parametrize("headers", [
    {},
    {"X-BH-User-Email": "ana@example.com", "X-BH-User-Id": "1"},
    {"X-BH-Identity": "lixo"},
    {"X-BH-Identity": "lixo.lixo"},
    signed(key="chave-de-outro-servico"),
    signed(exp=1),
])
def test_cabecalho_forjado_ou_vencido_e_recusado(client, headers):
    assert client.get("/api/auth/me", headers=headers).status_code == 401


def test_mudar_o_conteudo_invalida_a_assinatura(client):
    value = signed("beto@example.com", admin=False)["X-BH-Identity"]
    forged = signed("beto@example.com", admin=True, key="x")["X-BH-Identity"].split(".")[0] + "." + value.split(".")[1]
    assert client.get("/api/auth/me", headers={"X-BH-Identity": forged}).status_code == 401


def test_nao_ha_senha_nem_primeiro_administrador(client):
    body = {"name": "Intruso", "email": "x@example.com", "password": "senha-de-teste-1"}
    assert client.get("/api/auth/setup").json()["needed"] is False
    for path in ("setup", "login", "register", "forgot", "setup/"):
        assert client.post(f"/api/auth/{path}", json=body).status_code == 403


def test_mudanca_so_parte_das_proprias_telas(client):
    client.get("/api/auth/me", headers=signed())
    evil = signed() | {"Origin": "https://n8n.app.example.com"}
    assert client.patch("/api/auth/me", json={"name": "Trocado"}, headers=evil).status_code == 403
    own = signed() | {"Origin": "http://testserver"}
    assert client.patch("/api/auth/me", json={"name": "Ana Exemplo"}, headers=own).status_code == 200


def test_conta_desativada_nao_entra(client):
    client.get("/api/auth/me", headers=signed())
    beto = client.get("/api/auth/me", headers=signed("beto@example.com", admin=False)).json()
    client.patch(f"/api/users/{beto['id']}", json={"active": False}, headers=signed())
    assert client.get("/api/auth/me", headers=signed("beto@example.com", admin=False)).status_code == 403


def test_sem_a_chave_o_cabecalho_nao_vale(client, monkeypatch):
    monkeypatch.delenv("BIHOSTER_IDENTITY_KEY")
    assert client.get("/api/auth/me", headers=signed()).status_code == 401


def test_lista_os_outros_servicos_que_vem_na_identidade(client):
    def with_apps(apps):
        encode = lambda raw: base64.urlsafe_b64encode(raw).decode().rstrip("=")
        body = encode(json.dumps({"email": "ana@example.com", "name": "Ana", "admin": True, "exp": time.time() + 60,
                                  "apps": apps}).encode())
        return {"X-BH-Identity": f"{body}.{encode(hmac.new(KEY.encode(), body.encode(), hashlib.sha256).digest())}"}

    good = {"name": "n8n", "url": "https://n8n.example.com", "icon": "hub", "tab": False}
    bad = {"name": "x", "url": "javascript:alert(1)"}
    assert client.get("/api/apps", headers=with_apps([good, bad, "solto"])).json() == [good]
    assert client.get("/api/apps", headers=signed()).json() == []
    assert client.get("/api/apps").status_code == 401


def with_extra(name="Ana", **extra):
    encode = lambda raw: base64.urlsafe_b64encode(raw).decode().rstrip("=")
    body = encode(json.dumps({"email": "ana@example.com", "name": name, "admin": True, "exp": time.time() + 60,
                              **extra}).encode())
    return {"X-BH-Identity": f"{body}.{encode(hmac.new(KEY.encode(), body.encode(), hashlib.sha256).digest())}"}


def test_nome_e_foto_acompanham_o_bihoster(client):
    photo = "https://bi.example.com/static/uploads/avatar-1.jpg"
    me = client.get("/api/auth/me", headers=with_extra("ANA DA SILVA", picture=photo)).json()
    assert (me["name"], me["picture_url"]) == ("Ana da Silva", photo)
    assert client.get("/api/pictures", headers=with_extra("Ana da Silva", picture=photo)).json() == {"Ana da Silva": photo}
    me = client.get("/api/auth/me", headers=with_extra("Ana Souza", picture="http://outro/x.jpg")).json()
    assert (me["name"], me["picture_url"]) == ("Ana Souza", None)


def test_resumo_da_conta_vem_da_identidade(client):
    account = {"google": True, "member_since": "2026-01-05T12:00:00+00:00", "last_login": None, "groups": ["Dados"],
               "google_domain": "example.com", "google_workspace": True, "locale": "pt-BR"}
    assert client.get("/api/portal-account", headers=with_extra(account=account)).json() == account
    assert client.get("/api/portal-account", headers=signed()).json() is None


def test_marca_do_portal_vale_no_task(client):
    brand = {"name": "Minha Empresa", "primary": "#112233", "secondary": "#445566", "timezone": "America/Manaus",
             "logo": "https://bi.example.com/static/uploads/logo.png", "favicon": None}
    client.get("/api/auth/me", headers=with_extra(brand=brand))
    shown = client.get("/api/appearance").json()
    assert (shown["company_name"], shown["primary_color"], shown["timezone"]) == ("Minha Empresa", "#112233", "America/Manaus")
    assert shown["logo_url"] == brand["logo"]
    # Portal antigo nao manda a marca, e a que ja veio continua valendo
    client.get("/api/auth/me", headers=signed())
    assert client.get("/api/appearance").json()["company_name"] == "Minha Empresa"
