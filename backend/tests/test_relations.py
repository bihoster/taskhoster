def test_subtarefa_e_dependencia(admin):
    base = f"/api/workspaces/{admin.post('/api/workspaces', json={'name': 'Ligacoes'}).json()['id']}"
    project = admin.post(f"{base}/projects", json={"name": "Site"}).json()["id"]
    board = lambda: {t["id"]: t for t in admin.get(f"{base}/projects/{project}/board").json()["tasks"]}
    column = admin.get(f"{base}/projects/{project}/board").json()["columns"][0]["id"]
    a, b, c = (admin.post(f"{base}/projects/{project}/tasks", json={"column_id": column, "title": n}).json()["id"] for n in "ABC")

    child = admin.post(f"{base}/tasks/{a}/subtasks", json={"title": "Parte"}).json()
    assert child["parent_id"] == a and board()[child["id"]]["parent_id"] == a
    assert admin.post(f"{base}/tasks/{child['id']}/subtasks", json={"title": "Neta"}).status_code == 400

    assert admin.put(f"{base}/tasks/{a}/depends/{b}").status_code == 204
    assert admin.put(f"{base}/tasks/{b}/depends/{c}").status_code == 204
    # Nem direto nem pela volta mais longa
    assert admin.put(f"{base}/tasks/{a}/depends/{a}").status_code == 400
    assert admin.put(f"{base}/tasks/{c}/depends/{a}").status_code == 400
    assert board()[a]["depends"] == [b]
    assert admin.delete(f"{base}/tasks/{a}/depends/{b}").status_code == 204
    assert board()[a]["depends"] == []
    history = [e["what"] for e in admin.get(f"{base}/tasks/{a}/history").json()]
    assert history[-1] == 'tirou a dependência de TH-%d "B"' % b
