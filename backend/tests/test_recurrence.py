from datetime import date, timedelta

from app.recurrence import next_due
from tests.conftest import today
from tests.test_projects import make_project


def test_proximo_vencimento():
    today = date(2026, 12, 24)
    assert next_due(date(2026, 12, 24), "semanal", today) == date(2026, 12, 31)
    # Atrasada pula os vencimentos que ja passaram
    assert next_due(date(2026, 12, 1), "semanal", today) == date(2026, 12, 29)
    assert next_due(date(2026, 12, 31), "mensal", today) == date(2027, 1, 31)
    assert next_due(date(2027, 1, 31), "mensal", today) == date(2027, 2, 28)
    assert next_due(None, "diaria", today) == date(2026, 12, 25)


def test_concluir_cria_a_proxima_uma_vez_so(admin):
    base, project, columns = make_project(admin)
    task = admin.post(f"{base}/projects/{project}/tasks", json={"title": "Atualizar painel", "column_id": columns[1]}).json()["id"]
    due = today() + timedelta(days=2)
    admin.post(f"{base}/tasks/{task}/checklist", json={"text": "Conferir"})
    admin.patch(f"{base}/tasks/{task}", json={"recurrence": "semanal", "due": due.isoformat()})

    def board():
        return {t["id"]: t for t in admin.get(f"{base}/projects/{project}/board").json()["tasks"]}

    assert len(board()) == 1
    admin.patch(f"{base}/tasks/{task}", json={"column_id": columns[-1]})
    tasks = board()
    assert len(tasks) == 2 and tasks[task]["recurrence"] is None
    new = next(t for i, t in tasks.items() if i != task)
    assert (new["column_id"], new["recurrence"], new["due"]) == (columns[0], "semanal", (due + timedelta(days=7)).isoformat())
    assert (new["check_total"], new["check_done"]) == (1, 0)

    admin.patch(f"{base}/tasks/{task}", json={"column_id": columns[0]})
    admin.patch(f"{base}/tasks/{task}", json={"done": True})
    assert len(board()) == 2
    admin.patch(f"{base}/tasks/{new['id']}", json={"done": True})
    assert len(board()) == 3
