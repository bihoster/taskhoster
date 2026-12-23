import pytest

from app import signup
from tests.conftest import ADMIN

NEW = {"name": "Carla Exemplo", "email": "carla@example.com", "password": "senha-de-teste-3"}


@pytest.fixture
def google(monkeypatch):
    """Faz o papel do Google: o token e o proprio e-mail."""
    def verify(token, client_id):
        if token == "falso":
            raise ValueError("token")
        return {"email": token, "email_verified": True, "name": "Pelo Google"}

    monkeypatch.setattr(signup, "verify_google_token", verify)


def enable(admin, **extra):
    body = {"google_enabled": True, "google_client_id": "abc.apps.googleusercontent.com"} | extra
    assert admin.put("/api/appearance", json=body).status_code == 200


def test_criacao_de_conta(admin):
    assert admin.post("/api/auth/register", json=NEW).status_code == 403
    admin.put("/api/appearance", json={"allow_registration": True})
    assert admin.post("/api/auth/register", json=NEW).status_code == 201
    assert admin.post("/api/auth/register", json=NEW).status_code == 409
    admin.post("/api/auth/login", json=NEW)
    assert admin.get("/api/auth/me").json()["is_admin"] is False
    # Sem area e sem permissao, nao ve ninguem nem registro nenhum
    assert admin.get("/api/workspaces").json() == []
    assert admin.get("/api/users/names").status_code == 403
    assert admin.get("/api/audit/options").json()["users"] == []
    assert admin.get("/api/audit/search").json()["total"] == 0


def test_cadastro_tem_limite(admin):
    admin.put("/api/appearance", json={"allow_registration": True})
    for i in range(5):
        admin.post("/api/auth/register", json=NEW | {"email": f"p{i}@example.com"})
    assert admin.post("/api/auth/register", json=NEW).status_code == 429


def test_google(admin, google):
    token = {"id_token": "davi@empresa.com"}
    assert admin.post("/api/auth/google", json=token).status_code == 403
    enable(admin)
    assert admin.post("/api/auth/google", json={"id_token": "falso"}).status_code == 401
    # cadastro fechado e sem dominio liberado: conta nova nao entra
    assert admin.post("/api/auth/google", json=token).status_code == 403
    enable(admin, google_domains="empresa.com")
    assert admin.post("/api/auth/google", json={"id_token": "x@outra.com"}).status_code == 403
    response = admin.post("/api/auth/google", json=token)
    assert response.status_code == 200 and response.json()["google"] is True
    assert admin.get("/api/auth/me").json()["email"] == "davi@empresa.com"


def test_google_tira_a_senha_de_quem_cadastrou_o_email_alheio(admin, google):
    admin.put("/api/appearance", json={"allow_registration": True})
    enable(admin)
    admin.post("/api/auth/register", json=NEW)
    assert admin.post("/api/auth/google", json={"id_token": NEW["email"]}).status_code == 200
    assert admin.post("/api/auth/login", json=NEW).status_code == 401
    # conta criada pelo administrador mantem a senha dela
    assert admin.post("/api/auth/google", json={"id_token": ADMIN["email"]}).status_code == 200
    assert admin.post("/api/auth/login", json=ADMIN).status_code == 200


def test_so_administrador_mexe_na_autenticacao(admin):
    bruno = admin.post("/api/users", json=NEW).json()["id"]
    admin.put(f"/api/permissions/user/{bruno}", json={"keys": ["sistema.administrar"]})
    admin.post("/api/auth/login", json=NEW)
    assert admin.put("/api/appearance", json={"company_name": "X"}).status_code == 200
    for body in ({"google_client_id": "outro"}, {"allow_registration": True}, {"google_enabled": True}):
        assert admin.put("/api/appearance", json=body).status_code == 403
