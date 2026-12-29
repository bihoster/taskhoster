"""Grupos de área: só membros, valem só nela e deixam de valer para quem sai."""

from tests.conftest import ADMIN
from tests.test_auth import BRUNO


def _keys(client, area):
    client.post("/api/auth/login", json=BRUNO)
    found = client.get("/api/access/me").json()["areas"].get(str(area), [])
    client.post("/api/auth/login", json=ADMIN)
    return found


def test_grupo_de_area(admin):
    area = admin.post("/api/workspaces", json={"name": "Uma"}).json()["id"]
    other = admin.post("/api/workspaces", json={"name": "Outra"}).json()["id"]
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    group = admin.post("/api/groups", json={"name": "Lideres", "workspace_id": area}).json()["id"]
    assert [g["name"] for g in admin.get("/api/groups", params={"workspace_id": area}).json()] == ["Lideres"]
    assert "Lideres" not in [g["name"] for g in admin.get("/api/groups").json()]

    # Fora da area nao entra no grupo, e o grupo nao ganha permissao em outra area nem no sistema
    assert admin.put(f"/api/groups/{group}/members/{bruno}").status_code == 400
    for scope in (other, None):
        assert admin.put(f"/api/permissions/group/{group}", json={"workspace_id": scope, "keys": ["area.configurar"]}).status_code == 400

    admin.post(f"/api/workspaces/{area}/members", json={"user_id": bruno})
    admin.post(f"/api/workspaces/{other}/members", json={"user_id": bruno})
    assert admin.put(f"/api/groups/{group}/members/{bruno}").status_code == 204
    assert admin.put(f"/api/permissions/group/{group}", json={"workspace_id": area, "keys": ["area.configurar"]}).status_code == 204
    assert "area.configurar" in _keys(admin, area)
    assert "area.configurar" not in _keys(admin, other)

    admin.delete(f"/api/workspaces/{area}/members/{bruno}")
    assert "area.configurar" not in _keys(admin, area)
    assert admin.get("/api/groups", params={"workspace_id": area}).json()[0]["members"] == []


def test_administrador_de_area_so_mexe_na_area_dele(admin):
    area = admin.post("/api/workspaces", json={"name": "Dele"}).json()["id"]
    other = admin.post("/api/workspaces", json={"name": "Alheia"}).json()["id"]
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    outsider = admin.post("/api/users", json={**BRUNO, "email": "davi@example.com", "name": "Davi Exemplo"}).json()["id"]
    admin.post(f"/api/workspaces/{area}/members", json={"user_id": bruno})
    general = admin.post("/api/groups", json={"name": "Geral de teste"}).json()["id"]
    foreign = admin.post("/api/groups", json={"name": "De fora", "workspace_id": other}).json()["id"]
    assert admin.put(f"/api/permissions/user/{bruno}", json={"workspace_id": area, "keys": ["area.permissoes"]}).status_code == 204

    admin.post("/api/auth/login", json=BRUNO)
    mine = admin.post("/api/groups", json={"name": "Do Bruno", "workspace_id": area}).json()["id"]
    assert [g["name"] for g in admin.get("/api/groups", params={"workspace_id": area}).json()] == ["Do Bruno"]
    assert admin.get("/api/permissions/catalog").status_code == 200
    mine_grants = f"/api/permissions/group/{mine}"
    assert admin.put(mine_grants, json={"workspace_id": area, "keys": ["tarefa.criar"]}).status_code == 204
    # Não dá o que não tem, nem sai da área dele
    assert admin.put(mine_grants, json={"workspace_id": area, "keys": ["tarefa.criar", "area.configurar"]}).status_code == 403
    assert admin.get("/api/groups").status_code == 403
    assert admin.get("/api/groups", params={"workspace_id": other}).status_code == 403
    assert admin.post("/api/groups", json={"name": "Geral novo"}).status_code == 403
    assert admin.delete(f"/api/groups/{foreign}").status_code == 403
    assert admin.delete(f"/api/groups/{general}").status_code == 403
    assert admin.put(f"/api/permissions/group/{general}", json={"workspace_id": area, "keys": ["tarefa.criar"]}).status_code == 404
    assert admin.put(f"/api/permissions/user/{outsider}", json={"workspace_id": area, "keys": ["tarefa.criar"]}).status_code == 404
    assert admin.get(f"/api/permissions/user/{bruno}").status_code == 403
    seen = admin.get(f"/api/permissions/user/{bruno}", params={"workspace_id": area}).json()
    assert {g["workspace_id"] for g in seen["direct"] + seen["inherited"]} <= {area, None}
