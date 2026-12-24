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
