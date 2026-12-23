from tests.conftest import ADMIN
from tests.test_auth import BRUNO
from tests.test_projects import make_project


def setup_bruno(admin):
    base, project, columns = make_project(admin)
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.post("/api/workspaces/1/members", json={"user_id": bruno})
    return base, project, columns, bruno


def default_group(admin):
    return admin.get("/api/groups").json()[0]["id"]


def test_participante_mantem_o_que_fazia_ate_tirarem_do_grupo_padrao(admin):
    base, project, columns, _ = setup_bruno(admin)
    group = default_group(admin)
    admin.post("/api/auth/login", json=BRUNO)
    new = {"title": "A", "column_id": columns[0]}
    assert admin.post(f"{base}/projects/{project}/tasks", json=new).status_code == 201
    assert admin.post("/api/workspaces/1/members", json={"user_id": 1}).status_code == 403
    assert admin.post("/api/users", json=BRUNO).status_code == 403
    assert admin.get("/api/groups").status_code == 403

    admin.post("/api/auth/login", json=ADMIN)
    admin.put(f"/api/permissions/group/{group}", json={"keys": []})
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.post(f"{base}/projects/{project}/tasks", json=new).status_code == 403
    assert admin.patch(f"{base}/tasks/1", json={"title": "B"}).status_code == 403
    assert admin.post(f"{base}/tasks/1/comments", json={"body": "oi"}).status_code == 403
    assert admin.post(f"{base}/projects", json={"name": "Outro"}).status_code == 403
    assert admin.get("/api/audit/search").json()["total"] == 0
    # Ver o quadro continua: quem libera isso e a participacao na area
    assert admin.get(f"{base}/projects/{project}/board").status_code == 200


def test_ninguem_da_o_que_nao_tem(admin):
    base, project, columns, bruno = setup_bruno(admin)
    admin.put(f"/api/permissions/user/{bruno}", json={"keys": ["permissoes.editar"]})
    admin.post("/api/auth/login", json=BRUNO)
    mine = f"/api/permissions/user/{bruno}"
    assert admin.put(mine, json={"keys": ["permissoes.editar", "usuarios.gerenciar"]}).status_code == 403
    assert admin.put(mine, json={"workspace_id": 1, "keys": ["area.participantes"]}).status_code == 403
    assert admin.put(mine, json={"workspace_id": 1, "keys": ["tarefa.criar"]}).status_code == 204
    assert admin.put(mine, json={"workspace_id": 1, "keys": ["usuarios.gerenciar"]}).status_code == 400
    assert admin.put("/api/permissions/user/1", json={"keys": []}).status_code == 400

    admin.post("/api/auth/login", json=ADMIN)
    group = admin.post("/api/groups", json={"name": "Chefia"}).json()["id"]
    admin.put(f"/api/permissions/group/{group}", json={"keys": ["usuarios.gerenciar"]})
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.put(f"/api/groups/{group}/members/{bruno}").status_code == 403
    assert admin.delete(f"/api/groups/{group}").status_code == 403

    admin.post("/api/auth/login", json=ADMIN)
    assert admin.put(f"/api/groups/{group}/members/{bruno}").status_code == 204
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.get("/api/users").status_code == 200
    # Gerenciar usuarios nao alcanca o administrador
    assert admin.patch("/api/users/1", json={"active": False}).status_code == 403
    assert "usuarios.gerenciar" in admin.get("/api/access/me").json()["system"]


def test_reverter(admin):
    base, project, columns, bruno = setup_bruno(admin)
    task = admin.post(f"{base}/projects/{project}/tasks", json={"title": "Antes", "column_id": columns[0]}).json()["id"]
    admin.patch(f"{base}/tasks/{task}", json={"title": "Depois", "due": "2027-01-10"})

    def rows():
        return admin.get("/api/audit/search?page_size=100").json()["items"]

    title = next(r for r in rows() if "título" in (r["details"] or ""))
    assert title["revertible"]
    admin.post("/api/auth/login", json=BRUNO)
    assert not any(r["revertible"] for r in rows())
    assert admin.post(f"/api/audit/{title['id']}/revert").status_code == 403

    admin.post("/api/auth/login", json=ADMIN)
    assert admin.post(f"/api/audit/{title['id']}/revert").status_code == 200
    assert admin.get(f"{base}/projects/{project}/board").json()["tasks"][0]["title"] == "Antes"
    assert admin.post(f"/api/audit/{title['id']}/revert").status_code == 404
    assert next(r for r in rows() if r["id"] == title["id"])["reverted_at"]

    due = next(r for r in rows() if "prazo" in (r["details"] or ""))
    admin.patch(f"{base}/tasks/{task}", json={"due": "2027-02-01"})
    assert admin.post(f"/api/audit/{due['id']}/revert").status_code == 409

    added = next(r for r in rows() if r["action"] == "pessoa_incluida_na_area")
    assert admin.post(f"/api/audit/{added['id']}/revert").status_code == 200
    assert [p["id"] for p in admin.get("/api/workspaces/1/members").json()] == [1]


def test_raia(admin):
    base, project, columns, _ = setup_bruno(admin)
    board = f"{base}/projects/{project}/board"
    lane = admin.post(f"{base}/projects/{project}/lanes", json={"name": "Urgente"}).json()["id"]
    assert admin.post(f"{base}/projects/{project}/lanes", json={"name": "urgente"}).status_code == 409
    task = admin.post(f"{base}/projects/{project}/tasks", json={"title": "A", "column_id": columns[0]}).json()["id"]
    assert admin.patch(f"{base}/tasks/{task}", json={"lane_id": 999}).status_code == 404
    assert admin.patch(f"{base}/tasks/{task}", json={"lane_id": lane}).status_code == 200
    assert admin.get(board).json()["tasks"][0]["lane_id"] == lane
    moved = next(r for r in admin.get("/api/audit/search").json()["items"] if "raia" in (r["details"] or "") and r["revertible"])
    assert admin.post(f"/api/audit/{moved['id']}/revert").status_code == 200
    assert admin.get(board).json()["tasks"][0]["lane_id"] is None

    admin.put(f"/api/permissions/group/{default_group(admin)}", json={"keys": []})
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.post(f"{base}/projects/{project}/lanes", json={"name": "Outra"}).status_code == 403


def test_renomear_e_excluir_coluna_e_raia(admin):
    base, project, columns, _ = setup_bruno(admin)
    board = f"{base}/projects/{project}/board"
    lanes = f"{base}/projects/{project}/lanes"
    cols = f"{base}/projects/{project}/columns"
    lane = admin.post(lanes, json={"name": "Urgnte"}).json()["id"]
    assert admin.patch(f"{lanes}/{lane}", json={"name": "Urgente"}).json()["name"] == "Urgente"
    assert admin.patch(f"{cols}/{columns[0]}", json={"name": "Concluído"}).status_code == 409
    task = admin.post(f"{base}/projects/{project}/tasks",
                      json={"title": "A", "column_id": columns[0], "lane_id": lane}).json()["id"]
    assert admin.delete(f"{cols}/{columns[0]}").status_code == 409
    assert admin.delete(f"{lanes}/{lane}").status_code == 204
    data = admin.get(board).json()
    assert data["lanes"] == [] and data["tasks"][0]["lane_id"] is None
    assert any("excluída" in h["what"] for h in admin.get(f"{base}/tasks/{task}/history").json())
    # o numero da raia excluida nao volta a ser usado
    assert admin.post(lanes, json={"name": "Urgente"}).json()["id"] != lane

    for column in columns[1:]:
        assert admin.delete(f"{cols}/{column}").status_code == 204
    assert admin.patch(f"{base}/tasks/{task}", json={"column_id": columns[1]}).status_code == 404
    admin.delete(f"{base}/projects/{project}/columns/{columns[0]}")
    assert len(admin.get(board).json()["columns"]) == 1

    admin.put(f"/api/permissions/group/{default_group(admin)}", json={"keys": []})
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.patch(f"{cols}/{columns[0]}", json={"name": "X"}).status_code == 403
    assert admin.delete(f"{cols}/{columns[0]}").status_code == 403
