from tests.conftest import ADMIN
from tests.test_auth import BRUNO
from tests.test_projects import make_project


def test_trocar_nome_e_senha(admin):
    assert admin.patch("/api/auth/me", json={"name": " Ana Nova "}).json()["name"] == "Ana Nova"
    wrong = {"current_password": "errada", "new_password": "outra-senha-grande"}
    assert admin.post("/api/auth/password", json=wrong).status_code == 400
    same = {"current_password": ADMIN["password"], "new_password": ADMIN["password"]}
    assert admin.post("/api/auth/password", json=same).status_code == 400
    change = {"current_password": ADMIN["password"], "new_password": "outra-senha-grande"}
    assert admin.post("/api/auth/password", json=change).status_code == 204
    assert admin.get("/api/auth/me").status_code == 200
    assert admin.post("/api/auth/login", json=ADMIN).status_code == 401
    seen = [r["action"] for r in admin.get("/api/audit/search").json()["items"]]
    assert "senha_alterada" in seen and "nome_alterado" in seen


def test_busca_so_nas_minhas_areas(admin):
    base, project, columns = make_project(admin)
    task = admin.post(f"{base}/projects/{project}/tasks", json={"title": "Revisar 100%", "column_id": columns[0]}).json()["id"]
    assert [r["task_id"] for r in admin.get("/api/search?q=revisar").json()] == [task]
    assert [r["task_id"] for r in admin.get(f"/api/search?q=th-{task}").json()] == [task]
    assert admin.get("/api/search?q=_").json() == []
    admin.post("/api/users", json=BRUNO)
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.get("/api/search?q=revisar").json() == []
