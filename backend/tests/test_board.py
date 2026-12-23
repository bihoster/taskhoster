from tests.test_projects import make_project


def setup(admin, *titles):
    base, project, columns = make_project(admin)
    ids = [admin.post(f"{base}/projects/{project}/tasks", json={"title": t, "column_id": columns[0]}).json()["id"] for t in titles]
    return base, project, columns, ids


def board(admin, base, project):
    return admin.get(f"{base}/projects/{project}/board").json()


def order(admin, base, project, column):
    return [t["id"] for t in board(admin, base, project)["tasks"] if t["column_id"] == column]


def test_reordenar_cartoes(admin):
    base, project, columns, (a, b, c) = setup(admin, "A", "B", "C")
    assert admin.patch(f"{base}/tasks/{c}", json={"before_id": a}).status_code == 200
    assert order(admin, base, project, columns[0]) == [c, a, b]
    admin.patch(f"{base}/tasks/{c}", json={"before_id": None})
    assert order(admin, base, project, columns[0]) == [a, b, c]
    assert admin.patch(f"{base}/tasks/{a}", json={"before_id": 999}).status_code == 409
    history = [h["what"] for h in admin.get(f"{base}/tasks/{c}/history").json()]
    assert history.count('mudou a ordem na coluna "A fazer"') == 2
    # soltar no mesmo lugar nao registra nada
    admin.patch(f"{base}/tasks/{c}", json={"before_id": None})
    assert len(admin.get(f"{base}/tasks/{c}/history").json()) == len(history)


def test_mudar_de_coluna_no_lugar_escolhido(admin):
    base, project, columns, (a, b, c) = setup(admin, "A", "B", "C")
    admin.patch(f"{base}/tasks/{a}", json={"column_id": columns[1]})
    admin.patch(f"{base}/tasks/{b}", json={"column_id": columns[1]})
    assert order(admin, base, project, columns[1]) == [a, b]
    admin.patch(f"{base}/tasks/{c}", json={"column_id": columns[1], "before_id": b})
    assert order(admin, base, project, columns[1]) == [a, c, b]


def test_mover_coluna_e_contar_no_cartao(admin):
    base, project, columns, (a,) = setup(admin, "A")
    admin.post(f"{base}/tasks/{a}/comments", json={"body": "oi"})
    assert board(admin, base, project)["tasks"][0]["comments"] == 1
    assert admin.post(f"{base}/projects/{project}/columns/{columns[3]}/move", json={"index": 0}).status_code == 204
    assert [c["id"] for c in board(admin, base, project)["columns"]] == [columns[3], *columns[:3]]
    assert "Moveu coluna" in admin.get("/api/audit/search").text
