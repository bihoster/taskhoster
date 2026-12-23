from tests.conftest import ADMIN
from tests.test_auth import BRUNO, actions


def test_cada_pessoa_ve_so_as_suas_areas(admin, engine):
    finance = admin.post("/api/workspaces", json={"name": "Financeiro"}).json()["id"]
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.get("/api/workspaces").json() == []
    assert admin.get(f"/api/workspaces/{finance}/members").status_code == 404
    assert admin.get("/api/workspaces/all").status_code == 403
    assert admin.post("/api/workspaces", json={"name": "Outra"}).status_code == 403
    assert admin.post(f"/api/workspaces/{finance}/members", json={"user_id": bruno}).status_code == 403

    admin.post("/api/auth/login", json=ADMIN)
    assert admin.post(f"/api/workspaces/{finance}/members", json={"user_id": bruno}).status_code == 204
    admin.post("/api/auth/login", json=BRUNO)
    assert [w["name"] for w in admin.get("/api/workspaces").json()] == ["Financeiro"]

    admin.post("/api/auth/login", json=ADMIN)
    assert admin.delete(f"/api/workspaces/{finance}/members/{bruno}").status_code == 204
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.get("/api/workspaces").json() == []
    assert {"pessoa_incluida_na_area", "pessoa_removida_da_area"} <= set(actions(engine))


def test_area_com_nome_repetido_ou_vazio(admin):
    assert admin.post("/api/workspaces", json={"name": " Geral "}).status_code == 409
    assert admin.post("/api/workspaces", json={"name": "   "}).status_code == 422
