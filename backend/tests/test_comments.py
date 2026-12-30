from app.models import User
from app.notifications import mentioned
from tests.conftest import ADMIN
from tests.test_auth import BRUNO
from tests.test_projects import make_project


def test_mencao_pega_o_nome_inteiro():
    ana, ana_maria = User(name="Ana"), User(name="Ana Maria")
    assert mentioned("oi @ana maria!", [ana, ana_maria]) == [ana_maria]
    assert mentioned("oi @Ana, veja", [ana, ana_maria]) == [ana]
    assert mentioned("email@ana.com e @Anabela", [ana]) == []


def test_comentar_mencionar_e_avisar(admin):
    base, project, columns = make_project(admin)
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.post("/api/workspaces/1/members", json={"user_id": bruno})
    task = admin.post(f"{base}/projects/{project}/tasks", json={"title": "A", "column_id": columns[0]}).json()["id"]
    admin.patch(f"{base}/tasks/{task}", json={"assignee_ids": [bruno]})
    sent = admin.post(f"{base}/tasks/{task}/comments", json={"body": " @Bruno Teste pode ver? @Ana Exemplo "})
    assert sent.status_code == 201
    assert [c["who"] for c in admin.get(f"{base}/tasks/{task}/comments").json()] == ["Ana Exemplo"]
    assert admin.get(f"{base}/tasks/{task}/history").json()[-1]["what"] == "comentou"
    # Quem escreve nao recebe aviso de si mesmo
    assert admin.get("/api/notifications").json() == []

    admin.post("/api/auth/login", json=BRUNO)
    notices = admin.get("/api/notifications").json()
    assert [n["read"] for n in notices] == [False, False]
    assert "mencionou você" in notices[0]["text"] and notices[0]["project_id"] == project
    assert admin.post("/api/notifications/read").status_code == 204
    assert all(n["read"] for n in admin.get("/api/notifications").json())

    # Fora da area, os avisos dela somem
    admin.post("/api/auth/login", json=ADMIN)
    admin.delete(f"/api/workspaces/1/members/{bruno}")
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.get("/api/notifications").json() == []
    assert admin.get(f"{base}/tasks/{task}/comments").status_code == 404


def test_so_o_autor_edita_e_o_texto_antigo_fica(admin):
    base, project, columns = make_project(admin)
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.post("/api/workspaces/1/members", json={"user_id": bruno})
    task = admin.post(f"{base}/projects/{project}/tasks", json={"title": "A", "column_id": columns[0]}).json()["id"]
    url = f"{base}/tasks/{task}/comments"
    comment = admin.post(url, json={"body": "antes"}).json()["id"]
    edited = admin.patch(f"{url}/{comment}", json={"body": "depois"}).json()
    assert (edited["body"], edited["edited"], edited["mine"]) == ("depois", True, True)
    assert admin.get(f"{base}/tasks/{task}/history").json()[-1]["what"] == 'editou um comentário. Antes: "antes"'
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.patch(f"{url}/{comment}", json={"body": "outro"}).status_code == 403
    assert admin.get(url).json()[0]["mine"] is False
