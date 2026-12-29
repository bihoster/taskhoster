"""Pastas: o acesso desce da pasta para os quadros, e o quadro com acesso proprio continua valendo sozinho."""

from tests.conftest import ADMIN
from tests.test_auth import BRUNO

SECRET = "Painel reservado"


def _setup(admin):
    area = admin.post("/api/workspaces", json={"name": "Uma"}).json()["id"]
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.post(f"/api/workspaces/{area}/members", json={"user_id": bruno})
    base = f"/api/workspaces/{area}"
    folder = admin.post(f"{base}/folders", json={"name": "Power BI"}).json()["id"]
    board = admin.post(f"{base}/projects", json={"name": SECRET, "folder_id": folder}).json()["id"]
    return base, folder, board, bruno


def _names(client, base, path="projects"):
    return [item["name"] for item in client.get(f"{base}/{path}").json()]


def _as_bruno(admin):
    admin.post("/api/auth/login", json=BRUNO)


def _as_admin(admin):
    admin.post("/api/auth/login", json=ADMIN)


def test_pasta_restrita_esconde_os_quadros_dela(admin):
    base, folder, board, bruno = _setup(admin)
    assert admin.put(f"{base}/folders/{folder}/access", json={"base_level": 0}).status_code == 204
    _as_bruno(admin)
    assert _names(admin, base) == [] and _names(admin, base, "folders") == []
    assert admin.get(f"{base}/projects/{board}/board").status_code == 404

    _as_admin(admin)
    admin.put(f"{base}/folders/{folder}/access", json={"base_level": 0, "users": [{"id": bruno, "level": 1}]})
    _as_bruno(admin)
    assert _names(admin, base) == [SECRET] and _names(admin, base, "folders") == ["Power BI"]
    # Leitor na pasta: ve, mas nao cria tarefa
    column = admin.get(f"{base}/projects/{board}/board").json()["columns"][0]["id"]
    assert admin.post(f"{base}/projects/{board}/tasks", json={"title": "x", "column_id": column}).status_code == 403


def test_quadro_restrito_continua_escondido_dentro_de_pasta_aberta(admin):
    base, folder, board, bruno = _setup(admin)
    admin.put(f"{base}/folders/{folder}/access", json={"base_level": 0, "users": [{"id": bruno, "level": 3}]})
    assert admin.put(f"{base}/projects/{board}/access", json={"base_level": 0}).status_code == 204
    _as_bruno(admin)
    # A lista do quadro e a que vale: o nivel dado na pasta nao abre
    assert _names(admin, base) == []
    assert admin.get(f"{base}/projects/{board}/board").status_code == 404


def test_mover_apagar_e_permissao(admin):
    base, folder, board, bruno = _setup(admin)
    _as_bruno(admin)
    assert admin.put(f"{base}/folders/{folder}/access", json={"base_level": 0}).status_code == 403
    assert admin.put(f"{base}/projects/{board}/folder", json={"folder_id": None}).status_code == 403
    assert admin.delete(f"{base}/folders/{folder}").status_code == 403

    _as_admin(admin)
    assert admin.post(f"{base}/folders", json={"name": "power bi"}).status_code == 409
    assert admin.delete(f"{base}/folders/{folder}").status_code == 409
    assert admin.put(f"{base}/projects/{board}/folder", json={"folder_id": None}).status_code == 204
    assert admin.get(f"{base}/projects").json()[0]["folder_id"] is None
    assert admin.delete(f"{base}/folders/{folder}").status_code == 204
    assert _names(admin, base, "folders") == []
    assert admin.put(f"{base}/projects/{board}/folder", json={"folder_id": folder}).status_code == 404


def test_quadro_apagado_de_pasta_restrita_nao_aparece_na_auditoria_de_quem_nao_via(admin):
    base, folder, board, _ = _setup(admin)
    admin.put(f"{base}/folders/{folder}/access", json={"base_level": 0})
    admin.delete(f"{base}/projects/{board}")
    assert admin.delete(f"{base}/folders/{folder}").status_code == 204
    _as_bruno(admin)
    assert SECRET not in admin.get("/api/audit/search?page_size=100").text


def test_painel_conta_abertas_atrasadas_e_proximo_prazo(admin):
    base, _, board, _ = _setup(admin)
    column = admin.get(f"{base}/projects/{board}/board").json()["columns"][0]["id"]
    new = lambda title: admin.post(f"{base}/projects/{board}/tasks", json={"title": title, "column_id": column}).json()["id"]
    late, soon, done = new("atrasada"), new("futura"), new("feita")
    admin.patch(f"{base}/tasks/{late}", json={"due": "2020-01-01"})
    admin.patch(f"{base}/tasks/{soon}", json={"due": "2999-01-01"})
    admin.patch(f"{base}/tasks/{done}", json={"due": "2020-01-01", "done": True})
    found = admin.get(f"{base}/projects").json()[0]
    assert (found["open"], found["overdue"], found["next_due"]) == (2, 1, "2999-01-01")
