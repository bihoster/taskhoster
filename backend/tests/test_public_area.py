"""Area publica: quem nao foi convidado entra, e voltar a privada tira o acesso de novo."""

from tests.conftest import ADMIN
from tests.test_auth import BRUNO, actions


def _cenario(admin):
    area = admin.post("/api/workspaces", json={"name": "Aberta"}).json()["id"]
    base = f"/api/workspaces/{area}"
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    project = admin.post(f"{base}/projects", json={"name": "Projeto"}).json()["id"]
    column = admin.get(f"{base}/projects/{project}/board").json()["columns"][0]["id"]
    admin.post(f"{base}/projects/{project}/tasks", json={"title": "Cartao procurado", "column_id": column})
    return area, base, project, bruno


def test_publica_da_acesso_a_todos_e_privada_tira(admin, engine):
    area, base, project, bruno = _cenario(admin)
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.get(f"{base}/projects/{project}/board").status_code == 404
    assert admin.get("/api/search", params={"q": "procurado"}).json() == []

    admin.post("/api/auth/login", json=ADMIN)
    assert admin.patch(base, json={"public": True}).json()["public"] is True

    admin.post("/api/auth/login", json=BRUNO)
    assert [w["name"] for w in admin.get("/api/workspaces").json()] == ["Aberta"]
    assert admin.get(f"{base}/projects/{project}/board").status_code == 200
    assert str(area) in admin.get("/api/access/me").json()["areas"]
    assert len(admin.get("/api/search", params={"q": "procurado"}).json()) == 1
    assert bruno in [p["id"] for p in admin.get(f"{base}/members").json()]
    # Sem permissao, quem entrou por ser publica nao muda a visibilidade
    assert admin.patch(base, json={"public": False}).status_code == 403

    admin.post("/api/auth/login", json=ADMIN)
    assert admin.patch(base, json={"public": False}).json()["public"] is False
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.get("/api/workspaces").json() == []
    assert admin.get(f"{base}/projects/{project}/board").status_code == 404
    assert "area_alterada" in actions(engine)


def test_nas_outras_areas_nada_muda(admin):
    area, base, _, _ = _cenario(admin)
    closed = admin.post("/api/workspaces", json={"name": "Fechada"}).json()["id"]
    admin.patch(base, json={"public": True})
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.get(f"/api/workspaces/{closed}/members").status_code == 404
    assert [w["name"] for w in admin.get("/api/workspaces").json()] == ["Aberta"]


def test_areas_de_uma_pessoa(admin):
    area, base, _, bruno = _cenario(admin)
    listed = {w["name"]: w for w in admin.get(f"/api/users/{bruno}/areas").json()}
    assert listed["Aberta"]["member"] is False and listed["Aberta"]["public"] is False
    admin.post(f"{base}/members", json={"user_id": bruno})
    assert {w["name"]: w["member"] for w in admin.get(f"/api/users/{bruno}/areas").json()}["Aberta"] is True
    assert admin.get("/api/users/999/areas").status_code == 404
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.get(f"/api/users/{bruno}/areas").status_code == 403
