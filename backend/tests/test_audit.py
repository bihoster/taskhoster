from tests.conftest import ADMIN
from tests.test_auth import BRUNO
from tests.test_projects import make_project


def rows(client, query=""):
    return client.get(f"/api/audit/search{query}").json()["items"]


def test_conteudo_de_area_alheia_nao_sai_por_nenhum_caminho(admin):
    area = admin.post("/api/workspaces", json={"name": "Financeiro"}).json()["id"]
    base, project, columns = make_project(admin, workspace=area, name="Segredo")
    admin.post(f"{base}/projects/{project}/tasks", json={"title": "Sigiloso", "column_id": columns[0]})
    assert rows(admin, "?q=Segredo")
    admin.delete(f"/api/workspaces/{area}/members/1")
    assert rows(admin, "?q=Segredo") == [] and rows(admin, "?q=Sigiloso") == []
    hidden = [r for r in rows(admin, f"?workspace_id={area}") if r["action"] in ("projeto_criado", "tarefa_criada")]
    assert len(hidden) == 2 and all(r["details"] == "(conteúdo restrito à área)" for r in hidden)
    assert rows(admin, "?report_id=1") == []
    assert admin.get("/api/audit/summary").json()["top_reports"] == []
    assert admin.get("/api/audit/options").json()["reports"] == []


def test_pessoa_comum_ve_so_as_suas_areas(admin):
    make_project(admin)
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    area = admin.post("/api/workspaces", json={"name": "Financeiro"}).json()["id"]
    admin.post(f"/api/workspaces/{area}/members", json={"user_id": bruno})
    admin.post("/api/auth/login", json=BRUNO)
    mine = rows(admin)
    assert mine and {r["workspace_name"] for r in mine} == {"Financeiro"}
    assert rows(admin, "?workspace_id=1") == []
    options = admin.get("/api/audit/options").json()
    assert [a["name"] for a in options["collections"]] == ["Financeiro"]
    assert all(p["created_at"] is None for p in options["users"])
    assert admin.put("/api/audit/dashboard", json={"widgets": []}).status_code == 403


def test_filtros_paginas_e_graficos(admin):
    for n in range(30):
        admin.post("/api/workspaces", json={"name": f"Area {n}"})
    page = admin.get("/api/audit/search?page=2&page_size=20").json()
    assert page["total"] == 32 and len(page["items"]) == 12
    assert {r["action"] for r in rows(admin, "?action=admin_criado&action=area_criada&page_size=100")} \
        == {"admin_criado", "area_criada"}
    assert {r["entity"] for r in rows(admin, "?entity=user")} == {"user"}
    assert rows(admin, "?date_from=2999-01-01") == [] and rows(admin, "?date_to=2000-01-01") == []
    summary = admin.get("/api/audit/summary").json()
    assert summary["totals"]["events"] == 32 and sum(summary["by_hour"]) == 32
    result = admin.get("/api/audit/query?metric=changes&group_by=action").json()
    assert result["total"] == 32 and result["rows"][0]["value"] == 31
    assert admin.get("/api/audit/query?metric=people&group_by=none").json()["total"] == 1


def test_salvar_e_restaurar_o_painel(admin):
    admin.post("/api/auth/login", json=ADMIN)
    board = admin.get("/api/audit/dashboard").json()
    assert board["is_default"] and len(board["widgets"]) == 11
    saved = admin.put("/api/audit/dashboard", json={"widgets": board["widgets"][:2]}).json()
    assert not saved["is_default"] and len(saved["widgets"]) == 2
    assert admin.delete("/api/audit/dashboard").json()["is_default"]
    wrong = [{"id": "a", "type": "donut", "source": "by_day", "x": 0, "y": 0, "w": 4, "h": 4}]
    assert admin.put("/api/audit/dashboard", json={"widgets": wrong}).status_code == 422
