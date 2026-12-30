from tests.test_projects import make_project


def test_renomear_e_arquivar_projeto(admin):
    base, project, columns = make_project(admin)
    task = admin.post(f"{base}/projects/{project}/tasks", json={"title": "Achar", "column_id": columns[0]}).json()["id"]
    admin.post(f"{base}/projects", json={"name": "Outro"})
    assert admin.patch(f"{base}/projects/{project}", json={"name": "outro"}).status_code == 409
    assert admin.patch(f"{base}/projects/{project}", json={"name": "Site 2"}).json()["name"] == "Site 2"

    assert admin.patch(f"{base}/projects/{project}", json={"archived": True}).status_code == 200
    assert project not in [p["id"] for p in admin.get(f"{base}/projects").json()]
    assert [p["id"] for p in admin.get(f"{base}/projects?archived=true").json()] == [project]
    assert admin.get(f"{base}/projects/{project}/board").status_code == 404
    assert admin.patch(f"{base}/tasks/{task}", json={"title": "Outra"}).status_code == 404
    assert admin.get("/api/search?q=Achar").json() == []

    assert admin.patch(f"{base}/projects/{project}", json={"archived": False}).status_code == 200
    assert admin.get(f"{base}/projects/{project}/board").status_code == 200
    from tests.test_audit import rows
    actions = [r["action"] for r in rows(admin)]
    assert {"projeto_renomeado", "projeto_arquivado", "projeto_restaurado"} <= set(actions)


def test_minhas_tarefas_so_as_abertas_e_minhas(admin):
    base, project, columns = make_project(admin)
    me = admin.get("/api/auth/me").json()["id"]

    def task(title, column=0, mine=True, **change):
        created = admin.post(f"{base}/projects/{project}/tasks", json={"title": title, "column_id": columns[column]}).json()["id"]
        admin.patch(f"{base}/tasks/{created}", json={"assignee_ids": [me] if mine else [], **change})
        return created

    later = task("Sem prazo")
    soon = task("Com prazo", due="2027-01-05")
    task("De ninguem", mine=False)
    task("Na ultima coluna", column=-1)
    task("Feita", done=True)

    found = admin.get("/api/my-tasks").json()
    assert [t["task_id"] for t in found] == [soon, later]
    assert found[0]["column"] == "A fazer"


def test_descricao_do_quadro(admin):
    base = f"/api/workspaces/{admin.get('/api/workspaces').json()[0]['id']}"
    project = admin.post(f"{base}/projects", json={"name": "Com texto"}).json()["id"]
    url = f"{base}/projects/{project}"
    found = lambda: next(p["description"] for p in admin.get(f"{base}/projects").json() if p["id"] == project)
    assert admin.patch(url, json={"description": " Para a equipe "}).status_code == 200
    assert found() == "Para a equipe"
    admin.patch(url, json={"name": "Outro nome"})
    assert found() == "Para a equipe"
    admin.patch(url, json={"description": ""})
    assert found() is None
    assert admin.patch(url, json={"description": "x" * 2001}).status_code == 422


def test_inicio_da_equipe_so_para_quem_tem_permissao(admin):
    base, project, columns = make_project(admin)
    ana = {"email": "carla@example.com", "name": "Carla", "password": "senha-de-teste-123"}
    person = admin.post("/api/users", json=ana).json()["id"]
    admin.post(f"{base}/members", json={"user_id": person})
    me = admin.get("/api/auth/me").json()["id"]
    for title, owner in (("Minha", me), ("Da Carla", person), ("Sem dono", None)):
        task = admin.post(f"{base}/projects/{project}/tasks", json={"title": title, "column_id": columns[0]}).json()["id"]
        admin.patch(f"{base}/tasks/{task}", json={"assignee_ids": [owner]})

    titles = lambda scope: sorted(t["title"] for t in admin.get(f"/api/my-tasks?scope={scope}").json())
    assert titles("all") == ["Da Carla", "Minha", "Sem dono"]
    assert titles("unassigned") == ["Sem dono"]

    admin.post("/api/auth/logout")
    admin.post("/api/auth/login", json={"email": ana["email"], "password": ana["password"]})
    assert titles("mine") == ["Da Carla"]
    assert admin.get("/api/my-tasks?scope=all").status_code == 403
    assert admin.get("/api/my-tasks?scope=unassigned").status_code == 403
