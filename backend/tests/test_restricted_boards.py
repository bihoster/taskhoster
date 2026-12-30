"""Quadro restrito: quem não está na lista não o encontra em lugar nenhum."""

from tests.conftest import ADMIN
from tests.test_auth import BRUNO

SECRET = "Plano reservado"


def _setup(admin):
    area = admin.post("/api/workspaces", json={"name": "Uma"}).json()["id"]
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.post(f"/api/workspaces/{area}/members", json={"user_id": bruno})
    base = f"/api/workspaces/{area}"
    board = admin.post(f"{base}/projects", json={"name": SECRET}).json()["id"]
    column = admin.get(f"{base}/projects/{board}/board").json()["columns"][0]["id"]
    task = admin.post(f"{base}/projects/{board}/tasks", json={"title": "Tarefa sigilosa", "column_id": column}).json()["id"]
    # Atribuída antes de restringir, para sobrar aviso e tarefa no Início
    admin.patch(f"{base}/tasks/{task}", json={"assignee_ids": [bruno], "due": "2020-01-01"})
    admin.post(f"{base}/tasks/{task}/comments", json={"body": "comentário sigiloso"})
    return area, base, board, task, column, bruno


def _everything(client, base):
    """Tudo que a pessoa consegue ler por listas, num texto só."""
    paths = (f"{base}/projects", f"{base}/projects?archived=true", "/api/my-tasks", "/api/search?q=sigilosa",
             "/api/notifications", "/api/reports", "/api/reports/sprints", "/api/audit/search?page_size=100",
             "/api/audit/options", "/api/audit/summary")
    return " ".join(client.get(path).text for path in paths)


def test_quadro_restrito_some_de_todo_lugar(admin):
    _, base, board, task, column, _ = _setup(admin)
    admin.post("/api/auth/login", json=BRUNO)
    seen = _everything(admin, base)
    assert SECRET in seen and "Tarefa sigilosa" in seen
    admin.post("/api/auth/login", json=ADMIN)

    assert admin.put(f"{base}/projects/{board}/access", json={"base_level": 0}).status_code == 204
    admin.post("/api/auth/login", json=BRUNO)
    seen = _everything(admin, base)
    for word in (SECRET, "Tarefa sigilosa", "sigiloso"):
        assert word not in seen, word
    for path in (f"{base}/projects/{board}/board", f"{base}/projects/{board}/sprints", f"{base}/projects/{board}/automations",
                 f"{base}/tasks/{task}/history", f"{base}/tasks/{task}/comments", f"{base}/tasks/{task}/attachments",
                 f"{base}/tasks/{task}/checklists"):
        assert admin.get(path).status_code == 404, path
    assert admin.patch(f"{base}/tasks/{task}", json={"title": "Outro"}).status_code == 404
    assert admin.patch(f"{base}/projects/{board}", json={"name": "Outro"}).status_code == 404
    assert admin.post(f"{base}/projects/{board}/tasks", json={"title": "Outra", "column_id": column}).status_code == 404
    assert admin.post(f"{base}/tasks/{task}/copy").status_code == 404


def test_quem_esta_na_lista_ou_no_grupo_ve(admin):
    _, base, board, _, _, bruno = _setup(admin)
    path = f"{base}/projects/{board}/access"
    admin.put(path, json={"base_level": 0, "users": [{"id": bruno, "level": 4}]})
    admin.post("/api/auth/login", json=BRUNO)
    assert SECRET in _everything(admin, base)
    admin.post("/api/auth/login", json=ADMIN)

    group = admin.post("/api/groups", json={"name": "Gestores"}).json()["id"]
    admin.put(path, json={"base_level": 0, "groups": [{"id": group, "level": 3}]})
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.get(f"{base}/projects/{board}/board").status_code == 404
    admin.post("/api/auth/login", json=ADMIN)
    admin.put(f"/api/groups/{group}/members/{bruno}")
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.get(f"{base}/projects/{board}/board").status_code == 200
    admin.post("/api/auth/login", json=ADMIN)

    # Excluir o grupo não abre o quadro para ninguém
    assert admin.delete(f"/api/groups/{group}").status_code == 204
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.get(f"{base}/projects/{board}/board").status_code == 404


def test_administrador_so_ve_depois_de_se_incluir(admin):
    area, base, board, _, _, bruno = _setup(admin)
    assert admin.put(f"/api/permissions/user/{bruno}", json={"workspace_id": area, "keys": ["area.configurar"]}).status_code == 204
    admin.put(f"{base}/projects/{board}/access", json={"base_level": 0, "users": [{"id": bruno, "level": 4}]})
    # Bruno tira o administrador da lista
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.put(f"{base}/projects/{board}/access", json={"base_level": 0, "users": [{"id": bruno, "level": 4}]}).status_code == 204
    admin.post("/api/auth/login", json=ADMIN)

    assert admin.get(f"{base}/projects/{board}/board").status_code == 404
    assert SECRET not in _everything(admin, base)
    assert [b["name"] for b in admin.get(f"{base}/restricted-boards").json()] == [SECRET]
    assert admin.post(f"{base}/restricted-boards/{board}/join").status_code == 204
    assert admin.get(f"{base}/projects/{board}/board").status_code == 200
    assert "Entrou num projeto restrito" in admin.get("/api/audit/search?page_size=100").text


def test_so_quem_configura_a_area_muda_quem_ve(admin):
    _, base, board, _, _, _ = _setup(admin)
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.put(f"{base}/projects/{board}/access", json={"base_level": 0}).status_code == 403
    assert admin.get(f"{base}/restricted-boards").status_code == 403


def test_responsavel_precisa_ver_o_quadro(admin):
    _, base, board, task, _, bruno = _setup(admin)
    admin.patch(f"{base}/tasks/{task}", json={"assignee_ids": []})
    admin.put(f"{base}/projects/{board}/access", json={"base_level": 0})
    assert admin.patch(f"{base}/tasks/{task}", json={"assignee_ids": [bruno]}).status_code == 400


def test_cada_nivel_libera_o_seu(admin):
    _, base, board, task, column, bruno = _setup(admin)
    path = f"{base}/projects/{board}/access"

    def tries(level):
        assert admin.put(path, json={"base_level": 1, "users": [{"id": bruno, "level": level}] if level > 1 else []}).status_code == 204
        admin.post("/api/auth/login", json=BRUNO)
        found = (admin.post(f"{base}/tasks/{task}/comments", json={"body": "oi"}).status_code < 300,
                 admin.patch(f"{base}/tasks/{task}", json={"title": f"Nivel {level}"}).status_code < 300,
                 admin.post(f"{base}/projects/{board}/columns", json={"name": f"Coluna {level}"}).status_code < 300,
                 admin.get(path).status_code < 300)
        listed = admin.get(f"{base}/projects").json()[0]
        assert ("tarefa.editar" in listed["keys"]) == found[1] and listed["manage"] == found[3]
        admin.post("/api/auth/login", json=ADMIN)
        return found

    assert tries(1) == (False, False, False, False)
    assert tries(2) == (True, False, False, False)
    assert tries(3) == (True, True, False, False)
    assert tries(4) == (True, True, True, True)


def test_quadro_que_segue_a_area_continua_como_antes(admin):
    _, base, board, task, _, _ = _setup(admin)
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.patch(f"{base}/tasks/{task}", json={"title": "Novo"}).status_code == 200


def test_criar_quadro_e_permissao_separada_e_quem_tinha_continua(tmp_path):
    from sqlalchemy import create_engine

    from app.db import _add_board_columns

    engine = create_engine(f"sqlite:///{tmp_path / 'antigo.db'}")
    with engine.begin() as connection:
        connection.exec_driver_sql("CREATE TABLE projects (id INTEGER PRIMARY KEY)")
        connection.exec_driver_sql("CREATE TABLE grants (id INTEGER PRIMARY KEY, subject_type TEXT, subject_id INTEGER, workspace_id INTEGER, key TEXT)")
        connection.exec_driver_sql("INSERT INTO grants (subject_type, subject_id, key) VALUES ('group', 1, 'projeto.criar')")
    _add_board_columns(engine)
    _add_board_columns(engine)
    with engine.connect() as connection:
        keys = [row[0] for row in connection.exec_driver_sql("SELECT key FROM grants ORDER BY id")]
    assert keys == ["projeto.criar", "quadro.criar"]
    engine.dispose()


def test_num_quadro_que_segue_a_area_o_nivel_de_um_vale_so_para_ele(admin):
    _, base, board, task, _, bruno = _setup(admin)
    path = f"{base}/projects/{board}/access"

    def edits():
        admin.post("/api/auth/login", json=BRUNO)
        status = admin.patch(f"{base}/tasks/{task}", json={"title": "Mudou"}).status_code
        admin.post("/api/auth/login", json=ADMIN)
        return status

    assert admin.put(path, json={"base_level": None, "users": [{"id": bruno, "level": 1}]}).status_code == 204
    assert edits() == 403
    assert admin.get(path).json()["users"] == [{"id": bruno, "level": 1}]
    assert admin.put(path, json={"base_level": None, "users": []}).status_code == 204
    assert edits() == 200


def test_personalizar_da_so_os_itens_marcados(admin):
    _, base, board, task, _, bruno = _setup(admin)
    path = f"{base}/projects/{board}/access"
    custom = [{"id": bruno, "level": 1, "keys": ["tarefa.comentar"]}]
    assert admin.put(path, json={"base_level": None, "users": custom}).status_code == 204
    assert admin.get(path).json()["users"] == custom
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.post(f"{base}/tasks/{task}/comments", json={"body": "Oi"}).status_code == 201
    assert admin.patch(f"{base}/tasks/{task}", json={"title": "Mudou"}).status_code == 403
    admin.post("/api/auth/login", json=ADMIN)
    unknown = [{"id": bruno, "level": 1, "keys": ["area.configurar"]}]
    assert admin.put(path, json={"base_level": None, "users": unknown}).status_code == 400


def test_quadro_apagado_some_e_nao_volta(admin):
    _, base, board, task, _, bruno = _setup(admin)
    admin.post("/api/auth/login", json=BRUNO)
    admin.put(f"{base}/projects/{board}/access", json={"base_level": None, "users": []})
    admin.post("/api/auth/login", json=ADMIN)
    assert admin.delete(f"{base}/projects/{board}").status_code == 204
    assert board not in [p["id"] for p in admin.get(f"{base}/projects").json()]
    assert board not in [p["id"] for p in admin.get(f"{base}/projects?archived=true").json()]
    assert board not in [b["id"] for b in admin.get(f"{base}/restricted-boards").json()]
    assert admin.get(f"{base}/projects/{board}/board").status_code == 404
    assert admin.patch(f"{base}/tasks/{task}", json={"title": "Mudou"}).status_code == 404
    assert admin.patch(f"{base}/projects/{board}", json={"archived": False}).status_code == 404
