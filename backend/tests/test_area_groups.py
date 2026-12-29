"""Grupos do sistema com acesso a áreas: entra no grupo e ganha; sai e perde, menos o que foi convite direto."""

from tests.conftest import ADMIN
from tests.test_auth import BRUNO


def _setup(admin):
    area = admin.post("/api/workspaces", json={"name": "Uma"}).json()["id"]
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    group = admin.post("/api/groups", json={"name": "Analistas"}).json()["id"]
    return area, bruno, group


def _seen(client, area):
    client.post("/api/auth/login", json=BRUNO)
    names = [w["id"] for w in client.get("/api/workspaces").json()]
    keys = client.get("/api/access/me").json()["areas"].get(str(area), [])
    client.post("/api/auth/login", json=ADMIN)
    return area in names, keys


def test_grupo_da_e_tira_o_acesso(admin):
    area, bruno, group = _setup(admin)
    assert admin.put(f"/api/workspaces/{area}/groups/{group}").status_code == 204
    assert _seen(admin, area)[0] is False
    admin.put(f"/api/groups/{group}/members/{bruno}")
    assert admin.put(f"/api/permissions/group/{group}", json={"workspace_id": area, "keys": ["area.configurar"]}).status_code == 204
    inside, keys = _seen(admin, area)
    assert inside and "area.configurar" in keys
    person = next(p for p in admin.get(f"/api/workspaces/{area}/members").json() if p["id"] == bruno)
    assert person["invited"] is False and person["via_groups"] == ["Analistas"]

    admin.delete(f"/api/groups/{group}/members/{bruno}")
    inside, keys = _seen(admin, area)
    assert not inside and "area.configurar" not in keys


def test_convite_direto_fica_quando_sai_do_grupo(admin):
    area, bruno, group = _setup(admin)
    admin.put(f"/api/workspaces/{area}/groups/{group}")
    admin.put(f"/api/groups/{group}/members/{bruno}")
    admin.post(f"/api/workspaces/{area}/members", json={"user_id": bruno})
    admin.delete(f"/api/groups/{group}/members/{bruno}")
    assert _seen(admin, area)[0] is True
    # E o contrário: tirar o convite direto não tira o que vem do grupo
    admin.put(f"/api/groups/{group}/members/{bruno}")
    admin.delete(f"/api/workspaces/{area}/members/{bruno}")
    assert _seen(admin, area)[0] is True


def test_tirar_o_grupo_da_area_apaga_as_permissoes_dele_nela(admin):
    area, bruno, group = _setup(admin)
    admin.put(f"/api/workspaces/{area}/groups/{group}")
    admin.put(f"/api/groups/{group}/members/{bruno}")
    admin.put(f"/api/permissions/group/{group}", json={"workspace_id": area, "keys": ["area.configurar"]})
    assert admin.delete(f"/api/workspaces/{area}/groups/{group}").status_code == 204
    assert _seen(admin, area)[0] is False
    admin.put(f"/api/workspaces/{area}/groups/{group}")
    assert "area.configurar" not in _seen(admin, area)[1]


def test_quem_so_edita_permissoes_nao_abre_area_alheia_pelo_grupo(admin):
    area, bruno, group = _setup(admin)
    admin.put(f"/api/workspaces/{area}/groups/{group}")
    assert admin.put(f"/api/permissions/user/{bruno}", json={"workspace_id": None, "keys": ["permissoes.editar"]}).status_code == 204
    admin.post("/api/auth/login", json=BRUNO)
    # Entrar sozinho num grupo com acesso seria entrar numa área de que não participa
    assert admin.put(f"/api/groups/{group}/members/{bruno}").status_code == 404
    assert admin.put(f"/api/workspaces/{area}/groups/{group}").status_code == 404
    assert admin.get(f"/api/workspaces/{area}/members").status_code == 404


def test_administrador_de_area_so_mexe_na_area_dele(admin):
    area, bruno, group = _setup(admin)
    other = admin.post("/api/workspaces", json={"name": "Alheia"}).json()["id"]
    admin.post(f"/api/workspaces/{area}/members", json={"user_id": bruno})
    admin.put(f"/api/workspaces/{area}/groups/{group}")
    assert admin.put(f"/api/permissions/user/{bruno}", json={"workspace_id": area, "keys": ["area.permissoes"]}).status_code == 204

    admin.post("/api/auth/login", json=BRUNO)
    mine = f"/api/permissions/group/{group}"
    assert [g["name"] for g in admin.get(f"/api/workspaces/{area}/groups").json()] == ["Analistas"]
    assert admin.put(mine, json={"workspace_id": area, "keys": ["tarefa.criar"]}).status_code == 204
    assert admin.put(mine, json={"workspace_id": area, "keys": ["tarefa.criar", "area.configurar"]}).status_code == 403
    assert admin.put(mine, json={"workspace_id": other, "keys": ["tarefa.criar"]}).status_code == 403
    assert admin.get("/api/groups").status_code == 403
    assert admin.post("/api/groups", json={"name": "Novo"}).status_code == 403
    assert admin.delete(f"/api/groups/{group}").status_code == 403
    assert admin.get(f"/api/workspaces/{other}/groups").status_code == 404
