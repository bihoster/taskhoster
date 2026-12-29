"""Ciclo de vida: assumir, liberar, responsaveis e situacao."""

from tests.conftest import ADMIN
from tests.test_auth import BRUNO

CARLA = {"email": "carla@example.com", "name": "Carla", "password": BRUNO["password"]}


def _setup(admin):
    area = admin.post("/api/workspaces", json={"name": "Uma"}).json()["id"]
    ids = {}
    for person in (BRUNO, CARLA):
        ids[person["name"]] = admin.post("/api/users", json=person).json()["id"]
        admin.post(f"/api/workspaces/{area}/members", json={"user_id": ids[person["name"]]})
    base = f"/api/workspaces/{area}"
    board = admin.post(f"{base}/projects", json={"name": "Painel"}).json()["id"]
    return base, board, f"{base}/projects/{board}", ids[BRUNO["name"]], ids["Carla"]


def _state(client, base):
    found = client.get(f"{base}/projects").json()[0]
    return found["situation"], [p["name"] for p in found["responsibles"]]


def _login(client, person):
    client.post("/api/auth/login", json=person)


def _editor(admin, path, *ids):
    admin.put(f"{path}/access", json={"base_level": None, "users": [{"id": i, "level": 3} for i in ids]})


def test_assumir_liberar_e_o_livre_de_novo(admin):
    base, _, path, bruno, carla = _setup(admin)
    _editor(admin, path, bruno, carla)
    assert _state(admin, base) == ("planejado", [])
    _login(admin, BRUNO)
    assert admin.post(f"{path}/assume").status_code == 204
    assert _state(admin, base) == ("andamento", [BRUNO["name"]])
    _login(admin, CARLA)
    assert admin.post(f"{path}/assume").status_code == 409
    assert admin.put(f"{path}/situation", json={"situation": "pausado"}).status_code == 403
    assert admin.delete(f"{path}/responsibles/{bruno}").status_code == 403
    _login(admin, BRUNO)
    assert admin.delete(f"{path}/responsibles/{bruno}").status_code == 204
    assert _state(admin, base) == ("pausado", [])
    _login(admin, CARLA)
    assert admin.post(f"{path}/assume").status_code == 204
    assert _state(admin, base) == ("andamento", ["Carla"])


def test_incluidos_incluem_e_so_o_dono_tira(admin):
    base, _, path, bruno, carla = _setup(admin)
    _editor(admin, path, bruno, carla)
    _login(admin, BRUNO)
    admin.post(f"{path}/assume")
    assert admin.post(f"{path}/responsibles", json={"user_id": carla}).status_code == 204
    assert admin.delete(f"{path}/responsibles/{carla}").status_code == 403
    _login(admin, ADMIN)
    assert admin.delete(f"{path}/responsibles/{carla}").status_code == 204
    assert _state(admin, base) == ("andamento", [BRUNO["name"]])


def test_leitor_nao_assume_e_encerrado_nao_recebe_tarefa(admin):
    base, _, path, bruno, _ = _setup(admin)
    admin.put(f"{path}/access", json={"base_level": 1})
    _login(admin, BRUNO)
    assert admin.post(f"{path}/assume").status_code == 403
    _login(admin, ADMIN)
    column = admin.get(f"{path}/board").json()["columns"][0]["id"]
    assert admin.put(f"{path}/situation", json={"situation": "encerrado"}).status_code == 204
    assert admin.post(f"{path}/tasks", json={"title": "x", "column_id": column}).status_code == 409
    assert admin.post(f"{path}/assume").status_code == 409
    assert admin.put(f"{path}/situation", json={"situation": "andamento"}).status_code == 204
    assert admin.post(f"{path}/tasks", json={"title": "x", "column_id": column}).status_code == 201


def test_quem_sai_da_area_deixa_o_projeto_livre(admin):
    base, _, path, bruno, _ = _setup(admin)
    _editor(admin, path, bruno)
    _login(admin, BRUNO)
    admin.post(f"{path}/assume")
    _login(admin, ADMIN)
    admin.delete(f"{base}/members/{bruno}")
    assert _state(admin, base)[1] == []
