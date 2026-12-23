import pytest
from sqlalchemy import text

from tests.conftest import ADMIN

BRUNO = {"name": "Bruno Teste", "email": "bruno@example.com", "password": "senha-de-teste-2"}


def actions(engine) -> list[str]:
    with engine.connect() as connection:
        return [row[0] for row in connection.execute(text("SELECT action FROM audit_log ORDER BY id"))]


def test_primeiro_cadastro_vira_administrador_so_uma_vez(client):
    assert client.get("/api/auth/setup").json() == {"needed": True}
    assert client.post("/api/auth/setup", json=ADMIN).json()["is_admin"] is True
    assert client.get("/api/auth/setup").json() == {"needed": False}
    assert client.post("/api/auth/setup", json=BRUNO).status_code == 409


def test_entrar_sair_e_criar_pessoa_ficam_registrados(admin, engine):
    assert admin.post("/api/users", json=BRUNO).status_code == 201
    assert admin.post("/api/auth/logout").status_code == 204
    assert admin.get("/api/auth/me").status_code == 401
    login = {"email": "ANA@example.com", "password": ADMIN["password"]}
    assert admin.post("/api/auth/login", json=login).status_code == 200
    assert actions(engine) == ["admin_criado", "area_criada", "pessoa_criada", "saiu", "entrou"]


def test_pessoa_comum_nao_gerencia_pessoas(admin):
    admin.post("/api/users", json=BRUNO)
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.get("/api/users").status_code == 403
    assert admin.post("/api/users", json={**BRUNO, "email": "c@example.com"}).status_code == 403


def test_desativar_derruba_a_sessao(admin):
    bruno_id = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.post("/api/auth/login", json=BRUNO)
    bruno_cookie = admin.cookies.get("th_session")
    admin.cookies.clear()
    admin.post("/api/auth/login", json=ADMIN)
    assert admin.patch(f"/api/users/{bruno_id}", json={"active": False}).status_code == 200
    admin.cookies.clear()
    admin.cookies.set("th_session", bruno_cookie)
    assert admin.get("/api/auth/me").status_code == 401
    assert admin.post("/api/auth/login", json=BRUNO).status_code == 401


def test_senha_errada_repetida_bloqueia(admin, engine):
    wrong = {"email": ADMIN["email"], "password": "errada"}
    assert [admin.post("/api/auth/login", json=wrong).status_code for _ in range(6)] == [401] * 5 + [429]
    assert actions(engine).count("entrada_recusada") == 5


@pytest.mark.parametrize("command", [
    "DELETE FROM audit_log WHERE id = 1",
    "UPDATE audit_log SET action = 'x' WHERE id = 1",
])
def test_banco_recusa_mexer_na_auditoria(admin, engine, command):
    with pytest.raises(Exception, match="nao pode ser alterada"), engine.begin() as connection:
        connection.execute(text(command))
