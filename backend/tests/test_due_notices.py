from datetime import timedelta

from tests.conftest import today
from tests.test_projects import make_project


def test_avisa_prazo_uma_vez_e_ignora_concluida(admin):
    base, project, columns = make_project(admin)
    me = admin.get("/api/auth/me").json()["id"]

    def task(title, days, column=0):
        created = admin.post(f"{base}/projects/{project}/tasks", json={"title": title, "column_id": columns[column]}).json()["id"]
        due = (today() + timedelta(days=days)).isoformat()
        admin.patch(f"{base}/tasks/{created}", json={"assignee_ids": [me], "due": due})
        return created

    late = task("Atrasada", -3)
    task("Longe", 10)
    task("Na ultima coluna", -3, -1)
    done = task("Feita", -3)
    admin.patch(f"{base}/tasks/{done}", json={"done": True})

    notices = admin.get("/api/notifications").json()
    assert [n["task_id"] for n in notices] == [late]
    assert "está atrasada" in notices[0]["text"]
    assert len(admin.get("/api/notifications").json()) == 1


def test_aviso_de_prazo_some_quando_a_tarefa_e_resolvida(admin):
    base, project, columns = make_project(admin)
    me = admin.get("/api/auth/me").json()["id"]
    task = admin.post(f"{base}/projects/{project}/tasks", json={"title": "A", "column_id": columns[0]}).json()["id"]
    yesterday = (today() - timedelta(days=2)).isoformat()
    admin.patch(f"{base}/tasks/{task}", json={"assignee_ids": [me], "due": yesterday})
    assert [n["kind"] for n in admin.get("/api/notifications").json()] == ["late"]
    admin.patch(f"{base}/tasks/{task}", json={"done": True})
    assert admin.get("/api/notifications").json() == []
