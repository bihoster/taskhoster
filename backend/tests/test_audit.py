from tests.conftest import ADMIN
from tests.test_auth import BRUNO
from tests.test_projects import make_project


def rows(client, query=""):
    return client.get(f"/api/audit{query}").json()["items"]


def test_administrador_nao_le_conteudo_de_area_alheia(admin):
    area = admin.post("/api/workspaces", json={"name": "Financeiro"}).json()["id"]
    base, project, columns = make_project(admin, workspace=area, name="Segredo")
    admin.post(f"{base}/projects/{project}/tasks", json={"title": "A", "column_id": columns[0]})
    assert any(r["detail"] for r in rows(admin, f"?workspace_id={area}"))
    admin.delete(f"/api/workspaces/{area}/members/1")
    hidden = [r for r in rows(admin, f"?workspace_id={area}") if r["action"] in ("projeto_criado", "tarefa_criada")]
    assert len(hidden) == 2
    assert all(r["hidden"] and r["detail"] is None and r["target"] == "" for r in hidden)


def test_pessoa_comum_ve_so_as_suas_areas_e_filtra(admin):
    make_project(admin)
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    area = admin.post("/api/workspaces", json={"name": "Financeiro"}).json()["id"]
    admin.post(f"/api/workspaces/{area}/members", json={"user_id": bruno})
    admin.post("/api/auth/login", json=BRUNO)
    mine = rows(admin)
    assert mine and {r["area"] for r in mine} == {"Financeiro"}
    assert rows(admin, "?workspace_id=1") == []
    assert [a["name"] for a in admin.get("/api/audit/options").json()["areas"]] == ["Financeiro"]

    admin.post("/api/auth/login", json=ADMIN)
    assert {r["action"] for r in rows(admin, "?action=pessoa_criada")} == {"pessoa_criada"}
    assert {r["who"] for r in rows(admin, f"?actor={BRUNO['email']}")} == {BRUNO["email"]}
    assert rows(admin, "?since=2999-01-01T00:00:00Z") == []
    assert rows(admin, "?until=2000-01-01T00:00:00Z") == []


def test_paginas_de_cinquenta(admin):
    for n in range(55):
        admin.post("/api/workspaces", json={"name": f"Area {n}"})
    first = admin.get("/api/audit").json()
    assert len(first["items"]) == 50 and first["more"] is True
    rest = admin.get(f"/api/audit?before={first['items'][-1]['id']}").json()
    assert rest["more"] is False and rest["items"][-1]["action"] == "admin_criado"
