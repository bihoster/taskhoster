from datetime import timedelta

from tests.conftest import today
from tests.test_projects import make_project


def test_sprint_pontos_e_tarefas(admin):
    base, project, columns = make_project(admin)
    url = f"{base}/projects/{project}/sprints"
    body = {"name": "Sprint 1", "goal": " Entregar ", "start": "2027-01-04", "end": "2027-01-15"}
    first = admin.post(url, json=body).json()
    second = admin.post(url, json={**body, "name": "Sprint 2"}).json()
    assert (first["active"], first["goal"], second["active"]) == (True, "Entregar", False)
    assert admin.post(url, json=body).status_code == 409
    assert admin.post(url, json={**body, "name": "x", "end": "2027-01-01"}).status_code == 422

    admin.patch(f"{url}/{second['id']}", json={**body, "name": "Sprint 2", "active": True})
    assert [s["active"] for s in admin.get(url).json()] == [False, True]

    task = admin.post(f"{base}/projects/{project}/tasks", json={"title": "T", "column_id": columns[0]}).json()["id"]
    changed = admin.patch(f"{base}/tasks/{task}", json={"points": 5, "sprint_id": first["id"]}).json()
    assert (changed["points"], changed["sprint_id"]) == (5, first["id"])
    assert admin.patch(f"{base}/tasks/{task}", json={"points": 4}).status_code == 422
    assert admin.patch(f"{base}/tasks/{task}", json={"sprint_id": 999}).status_code == 404

    # Sprint de outro projeto nao entra
    other = admin.post(f"{base}/projects", json={"name": "Outro"}).json()["id"]
    foreign = admin.post(f"{base}/projects/{other}/sprints", json=body).json()["id"]
    assert admin.patch(f"{base}/tasks/{task}", json={"sprint_id": foreign}).status_code == 404

    assert admin.delete(f"{url}/{first['id']}").status_code == 204
    board = admin.get(f"{base}/projects/{project}/board").json()
    assert [(t["sprint_id"], t["points"]) for t in board["tasks"]] == [(None, 5)]


def test_encerrar_guarda_os_numeros_e_move_o_que_sobrou(admin):
    base, project, columns = make_project(admin)
    url = f"{base}/projects/{project}/sprints"
    body = {"goal": "", "start": "2027-01-04", "end": "2027-01-15"}
    first = admin.post(url, json={**body, "name": "Sprint 1"}).json()["id"]
    second = admin.post(url, json={**body, "name": "Sprint 2"}).json()["id"]

    def task(title, points):
        created = admin.post(f"{base}/projects/{project}/tasks", json={"title": title, "column_id": columns[0]}).json()["id"]
        admin.patch(f"{base}/tasks/{created}", json={"sprint_id": first, "points": points})
        return created

    done, open_task, gone = task("Feita", 5), task("Aberta", 3), task("Abandonada", 8)
    admin.patch(f"{base}/tasks/{done}", json={"column_id": columns[-1]})
    admin.patch(f"{base}/tasks/{gone}", json={"archived": True})

    assert admin.post(f"{url}/{first}/close", json={"move_to": first}).status_code == 422
    closed = admin.post(f"{url}/{first}/close", json={"move_to": second}).json()
    assert closed["result"] == {"planned_tasks": 2, "done_tasks": 1, "planned_points": 8, "done_points": 5}
    assert closed["closed_at"] and not closed["active"]
    tasks = {t["id"]: t["sprint_id"] for t in admin.get(f"{base}/projects/{project}/board").json()["tasks"]}
    assert (tasks[done], tasks[open_task], tasks[gone]) == (first, second, first)
    assert [s["active"] for s in admin.get(url).json()] == [False, True]

    # Encerrado nao muda mais
    assert admin.post(f"{url}/{first}/close", json={}).status_code == 409
    assert admin.delete(f"{url}/{first}").status_code == 409
    assert admin.patch(f"{url}/{first}", json={**body, "name": "Outro", "active": True}).status_code == 409
    assert admin.patch(f"{base}/tasks/{open_task}", json={"sprint_id": first}).status_code == 409

    # Sem destino, o que sobrou volta para a fila
    admin.post(f"{url}/{second}/close", json={})
    board = admin.get(f"{base}/projects/{project}/board").json()
    assert next(t["sprint_id"] for t in board["tasks"] if t["id"] == open_task) is None


def test_relatorio_do_sprint(admin):
    base, project, columns = make_project(admin)
    now_day = today()
    body = {"name": "Sprint 1", "goal": "", "start": str(now_day - timedelta(days=4)), "end": str(now_day + timedelta(days=5))}
    url = f"{base}/projects/{project}/sprints"
    sprint = admin.post(url, json=body).json()["id"]
    assert admin.post(url, json={**body, "name": "Longo", "end": str(now_day + timedelta(days=500))}).status_code == 422
    for title, points, column in (("A", 5, columns[-1]), ("B", 3, columns[0])):
        task = admin.post(f"{base}/projects/{project}/tasks", json={"title": title, "column_id": columns[0]}).json()["id"]
        admin.patch(f"{base}/tasks/{task}", json={"sprint_id": sprint, "points": points, "column_id": column})

    open_report = admin.get("/api/reports/sprints").json()[0]
    assert (open_report["planned_points"], open_report["done_points"], open_report["closed"]) == (8, 5, None)
    days = open_report["days"]
    assert len(days) == 10 and (days[0]["ideal"], days[-1]["ideal"]) == (8, 0)
    assert days[-1]["left"] is None
    assert [d["left"] for d in days if d["left"] is not None][-1] == 3

    admin.post(f"{url}/{sprint}/close", json={})
    closed = admin.get("/api/reports/sprints").json()[0]
    # O numero do encerramento fica, mesmo com a tarefa de volta para a fila
    assert (closed["planned_points"], closed["done_points"]) == (8, 5) and closed["closed"]
    assert admin.get(f"/api/reports/sprints?date_to={now_day - timedelta(days=30)}").json() == []
    assert admin.get("/api/reports/sprints?person_id=999").json() == []
    assert admin.get("/api/reports/export").status_code == 200
