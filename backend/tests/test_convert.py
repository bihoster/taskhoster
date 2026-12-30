"""Converter um quadro: pasta, um projeto por cartão, checklist e subtarefas como tarefas, sem perder acesso nem conteúdo."""

from tests.conftest import ADMIN
from tests.test_auth import BRUNO


def _setup(admin):
    area = admin.post("/api/workspaces", json={"name": "Uma"}).json()["id"]
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.post(f"/api/workspaces/{area}/members", json={"user_id": bruno})
    base = f"/api/workspaces/{area}"
    board = admin.post(f"{base}/projects", json={"name": "Power BI"}).json()["id"]
    columns = {c["name"]: c["id"] for c in admin.get(f"{base}/projects/{board}/board").json()["columns"]}
    new = lambda title, column: admin.post(f"{base}/projects/{board}/tasks",
                                           json={"title": title, "column_id": columns[column]}).json()["id"]
    return base, board, new, bruno


def test_quadro_vira_pasta_e_cartoes_viram_projetos(admin):
    base, board, new, bruno = _setup(admin)
    sales, costs = new("Painel de vendas", "Em revisão"), new("Painel de custos", "A fazer")
    admin.patch(f"{base}/tasks/{sales}", json={"assignee_ids": [bruno]})
    admin.post(f"{base}/tasks/{sales}/checklist", json={"text": "Modelar"})
    admin.post(f"{base}/tasks/{sales}/comments", json={"body": "combinado"})
    sub = admin.post(f"{base}/tasks/{sales}/subtasks", json={"title": "Publicar"}).json()["id"]
    label = admin.post(f"{base}/projects/{board}/labels", json={"name": "Urgente", "color": "#ff0000"}).json()["id"]
    admin.put(f"{base}/tasks/{sub}/labels/{label}")
    admin.put(f"{base}/projects/{board}/access", json={"base_level": 0, "users": [{"id": bruno, "level": 2}]})

    shown = admin.get(f"{base}/projects/{board}/conversion").json()
    assert shown["folder"] == "Power BI"
    assert [(p["name"], p["situation"], p["tasks"]) for p in shown["projects"]] == [
        ("Painel de vendas", "andamento", 3), ("Painel de custos", "planejado", 0)]
    # A previa nao muda nada
    assert admin.get(f"{base}/folders").json() == []

    admin.post("/api/auth/login", json=BRUNO)
    assert admin.post(f"{base}/projects/{board}/conversion").status_code == 403
    admin.post("/api/auth/login", json=ADMIN)
    assert admin.post(f"{base}/projects/{board}/conversion").status_code == 201

    folder = admin.get(f"{base}/folders").json()[0]
    assert folder["restricted"]
    projects = {p["name"]: p for p in admin.get(f"{base}/projects").json()}
    assert set(projects) == {"Painel de vendas", "Painel de custos"}
    assert all(p["folder_id"] == folder["id"] for p in projects.values())
    assert [r["id"] for r in projects["Painel de vendas"]["responsibles"]] == [bruno]
    content = admin.get(f"{base}/projects/{projects['Painel de vendas']['id']}/board").json()
    tasks = {t["title"]: t for t in content["tasks"]}
    assert set(tasks) == {"Painel de vendas", "Publicar", "Modelar"}
    assert tasks["Painel de vendas"]["comments"] == 1 and tasks["Painel de vendas"]["check_total"] == 0
    assert tasks["Publicar"]["label_ids"] == [content["labels"][0]["id"]] and tasks["Publicar"]["parent_id"] is None
    # O quadro antigo fica arquivado, com o cartao que nao precisou ir junto
    assert admin.get(f"{base}/projects/{board}/board").status_code == 404
    assert any(p["id"] == board for p in admin.get(f"{base}/projects", params={"archived": True}).json())
    assert costs


def test_quadro_sem_cartao_nao_converte(admin):
    base, board, _, _ = _setup(admin)
    assert admin.post(f"{base}/projects/{board}/conversion").status_code == 409
    assert admin.get(f"{base}/folders").json() == []
