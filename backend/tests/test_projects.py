from sqlalchemy import create_engine, text
from sqlalchemy.pool import StaticPool

from app.db import init_db
from tests.conftest import ADMIN
from tests.test_auth import BRUNO


def make_project(client, workspace=1, name="Site novo"):
    base = f"/api/workspaces/{workspace}"
    project = client.post(f"{base}/projects", json={"name": name}).json()["id"]
    columns = client.get(f"{base}/projects/{project}/board").json()["columns"]
    return base, project, [c["id"] for c in columns]


def test_criar_mover_e_ver_o_historico(admin):
    base, project, columns = make_project(admin)
    task = admin.post(f"{base}/projects/{project}/tasks", json={"title": "Formulário", "column_id": columns[0]}).json()
    change = {"column_id": columns[1], "priority": "Alta", "due": "2027-01-05", "assignee_ids": [1]}
    assert admin.patch(f"{base}/tasks/{task['id']}", json=change).status_code == 200
    # Repetir o mesmo valor nao gera registro
    admin.patch(f"{base}/tasks/{task['id']}", json={"priority": "Alta"})
    history = admin.get(f"{base}/tasks/{task['id']}/history").json()
    assert {h["who"] for h in history} == {"Ana Exemplo"}
    assert sorted(h["what"] for h in history) == sorted([
        'criou a tarefa em "A fazer"', 'moveu de "A fazer" para "Em andamento"',
        "mudou a prioridade de Média para Alta", "mudou o prazo para 05/01/2027",
        "incluiu Ana Exemplo como responsável",
    ])
    assert history[0]["at"].endswith("Z")
    saved = admin.get(f"{base}/projects/{project}/board").json()["tasks"][0]
    assert saved["column_id"] == columns[1] and saved["priority"] == "Alta"


def test_outra_area_nao_alcanca_nada(admin):
    base, project, columns = make_project(admin)
    task = admin.post(f"{base}/projects/{project}/tasks", json={"title": "Segredo", "column_id": columns[0]}).json()["id"]
    other = admin.post("/api/workspaces", json={"name": "Financeiro"}).json()["id"]
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.post(f"/api/workspaces/{other}/members", json={"user_id": bruno})
    # Responsavel precisa participar da area
    assert admin.patch(f"{base}/tasks/{task}", json={"assignee_ids": [bruno]}).status_code == 400

    admin.post("/api/auth/login", json=BRUNO)
    mine = f"/api/workspaces/{other}"
    for path in (f"{base}/projects", f"{base}/tasks/{task}/history",
                 f"{mine}/projects/{project}/board", f"{mine}/tasks/{task}/history"):
        assert admin.get(path).status_code == 404, path
    assert admin.patch(f"{mine}/tasks/{task}", json={"title": "x"}).status_code == 404
    _, _, his_columns = make_project(admin, workspace=other, name="Meu")
    assert admin.post(f"{mine}/projects/{project}/tasks", json={"title": "y", "column_id": his_columns[0]}).status_code == 404


def test_coluna_de_outro_projeto_e_recusada(admin):
    base, project, columns = make_project(admin)
    _, _, other_columns = make_project(admin, name="Outro")
    task = admin.post(f"{base}/projects/{project}/tasks", json={"title": "A", "column_id": columns[0]}).json()["id"]
    assert admin.patch(f"{base}/tasks/{task}", json={"column_id": other_columns[0]}).status_code == 404


def test_banco_da_etapa_1_ganha_as_colunas_novas():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    with engine.begin() as connection:
        connection.execute(text("CREATE TABLE audit_log (id INTEGER PRIMARY KEY, at DATETIME, actor_id INTEGER, "
                                "actor_email VARCHAR(254), action VARCHAR(60), target VARCHAR(254))"))
    init_db(engine)
    with engine.connect() as connection:
        names = {row[1] for row in connection.execute(text("PRAGMA table_info(audit_log)"))}
    assert {"workspace_id", "task_id", "detail"} <= names
