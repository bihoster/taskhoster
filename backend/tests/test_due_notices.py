from datetime import date, timedelta

from tests.test_projects import make_project


def test_avisa_prazo_uma_vez_e_ignora_concluida(admin):
    base, project, columns = make_project(admin)
    me = admin.get("/api/auth/me").json()["id"]

    def task(title, days, column=0):
        created = admin.post(f"{base}/projects/{project}/tasks", json={"title": title, "column_id": columns[column]}).json()["id"]
        due = (date.today() + timedelta(days=days)).isoformat()
        admin.patch(f"{base}/tasks/{created}", json={"assignee_id": me, "due": due})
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
