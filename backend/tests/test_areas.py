from app import workspaces
from tests.conftest import ADMIN
from tests.test_auth import BRUNO
from tests.test_projects import make_project

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 20


def test_criar_com_cor_descricao_e_pessoas(admin):
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    out = admin.post("/api/workspaces", json={"name": " Marketing ", "color": "#0052cc", "description": "Campanhas",
                                              "member_ids": [bruno, 999]}).json()
    assert (out["name"], out["color"], out["description"]) == ("Marketing", "#0052cc", "Campanhas")
    assert [u["id"] for u in admin.get(f"/api/workspaces/{out['id']}/members").json()] == [1, bruno]
    assert admin.post("/api/workspaces", json={"name": "Outra", "color": "red"}).status_code == 422


def test_quem_cria_configura_so_a_propria_area(admin):
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.put(f"/api/permissions/user/{bruno}", json={"keys": ["areas.criar"]})
    admin.post("/api/workspaces/1/members", json={"user_id": bruno})
    admin.post("/api/auth/login", json=BRUNO)
    mine = admin.post("/api/workspaces", json={"name": "Do Bruno"}).json()["id"]
    assert admin.patch(f"/api/workspaces/{mine}", json={"name": "Nova", "description": "x"}).json()["name"] == "Nova"
    assert admin.patch(f"/api/workspaces/{mine}", json={"name": "Geral"}).status_code == 409
    assert admin.patch("/api/workspaces/1", json={"name": "Minha"}).status_code == 403
    assert admin.post("/api/workspaces/1/archive").status_code == 403


def test_arquivar_esconde_sem_apagar(admin):
    base, project, columns = make_project(admin)
    admin.post(f"{base}/projects/{project}/tasks", json={"title": "Guardada", "column_id": columns[0]})
    assert admin.post("/api/workspaces/1/archive").status_code == 204
    assert admin.get("/api/workspaces").json() == []
    assert admin.get(f"{base}/projects").status_code == 404
    assert admin.get("/api/search?q=Guardada").json() == []
    assert admin.patch("/api/workspaces/1", json={"name": "X1"}).status_code == 409
    assert admin.get("/api/workspaces/all").json()[0]["archived"] is True
    assert admin.post("/api/workspaces/1/restore").status_code == 204
    assert admin.get("/api/search?q=Guardada").json()[0]["title"] == "Guardada"
    assert "Arquivou a área" in admin.get("/api/audit/search").text


def test_icone(admin, monkeypatch, tmp_path):
    monkeypatch.setattr(workspaces.database, "DATA_DIR", tmp_path)
    header = {"X-Taskhoster": "1"}
    bad = admin.post("/api/workspaces/1/icon", files={"file": ("a.png", b"<svg/>")}, headers=header)
    assert bad.status_code == 400
    out = admin.post("/api/workspaces/1/icon", files={"file": ("a.png", PNG)}, headers=header).json()
    assert admin.get(out["icon_url"]).content == PNG
    admin.post("/api/users", json=BRUNO)
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.get(out["icon_url"]).status_code == 404
    admin.post("/api/auth/login", json=ADMIN)
    assert admin.delete("/api/workspaces/1/icon").json()["icon_url"] is None


def test_icone_pronto(admin, monkeypatch, tmp_path):
    monkeypatch.setattr(workspaces.database, "DATA_DIR", tmp_path)
    out = admin.post("/api/workspaces", json={"name": "Vendas", "symbol": "shopping_cart"}).json()
    assert out["symbol"] == "shopping_cart"
    base = f"/api/workspaces/{out['id']}"
    assert admin.patch(base, json={"symbol": "<b>"}).status_code == 422
    with_image = admin.post(f"{base}/icon", files={"file": ("a.png", PNG)}, headers={"X-Taskhoster": "1"}).json()
    assert with_image["icon_url"]
    changed = admin.patch(base, json={"symbol": "star"}).json()
    assert changed["symbol"] == "star" and changed["icon_url"] is None and not list((tmp_path / "areas").iterdir())
    assert admin.patch(base, json={"symbol": ""}).json()["symbol"] is None
