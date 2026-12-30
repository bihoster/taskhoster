from datetime import timedelta

from tests.conftest import today
from tests.test_auth import BRUNO
from tests.test_projects import make_project


def test_regra_aplica_ao_entrar_na_coluna(admin):
    base, project, columns = make_project(admin)
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.post("/api/workspaces/1/members", json={"user_id": bruno})
    url = f"{base}/projects/{project}/automations"
    rule = {"column_id": columns[2], "assignee_id": bruno, "priority": "Alta", "due_days": 2}
    first = admin.put(url, json=rule).json()
    assert admin.put(url, json=rule).json()["id"] == first["id"] and len(admin.get(url).json()) == 1

    task = admin.post(f"{base}/projects/{project}/tasks", json={"title": "T", "column_id": columns[0]}).json()
    assert task["assignee_ids"] == []
    moved = admin.patch(f"{base}/tasks/{task['id']}", json={"column_id": columns[2]}).json()
    assert (moved["assignee_ids"], moved["priority"], moved["due"]) == ([bruno], "Alta", (today() + timedelta(days=2)).isoformat())
    history = [h["what"] for h in admin.get(f"{base}/tasks/{task['id']}/history").json()]
    assert sum("automa" in what for what in history) == 3

    # O que a pessoa escolhe junto com a mudanca de coluna vale mais que a regra
    admin.patch(f"{base}/tasks/{task['id']}", json={"column_id": columns[0]})
    chosen = admin.patch(f"{base}/tasks/{task['id']}", json={"column_id": columns[2], "priority": "Baixa"}).json()
    assert chosen["priority"] == "Baixa"

    # Criada direto na coluna tambem passa pela regra
    born = admin.post(f"{base}/projects/{project}/tasks", json={"title": "N", "column_id": columns[2]}).json()
    assert born["assignee_ids"] == [bruno]

    assert admin.delete(f"{url}/{first['id']}").status_code == 204
    assert admin.get(url).json() == []


def test_regra_vazia_ou_sem_permissao_e_recusada(admin):
    base, project, columns = make_project(admin)
    url = f"{base}/projects/{project}/automations"
    assert admin.put(url, json={"column_id": columns[0]}).status_code == 422
    assert admin.put(url, json={"column_id": columns[0], "assignee_id": 999}).status_code == 400
    assert admin.put(url, json={"column_id": 999, "priority": "Alta"}).status_code == 404

    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.post("/api/workspaces/1/members", json={"user_id": bruno})
    # Todo participante organiza o quadro, ate o administrador tirar isso do grupo padrao
    group = next(g["id"] for g in admin.get("/api/groups").json() if g["is_default"])
    admin.put(f"/api/permissions/group/{group}", json={"keys": []})
    admin.post("/api/auth/logout")
    admin.post("/api/auth/login", json={"email": BRUNO["email"], "password": BRUNO["password"]})
    assert admin.put(url, json={"column_id": columns[0], "priority": "Alta"}).status_code == 403
