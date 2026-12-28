from tests.test_board import board, order, setup


def test_etiquetas_no_cartao(admin):
    base, project, _, (a,) = setup(admin, "A")
    label = admin.post(f"{base}/projects/{project}/labels", json={"name": "Urgente", "color": "#c0392b"}).json()
    assert admin.post(f"{base}/projects/{project}/labels", json={"name": "urgente", "color": "#c0392b"}).status_code == 409
    assert admin.put(f"{base}/tasks/{a}/labels/{label['id']}").status_code == 204
    assert board(admin, base, project)["tasks"][0]["label_ids"] == [label["id"]]
    admin.delete(f"{base}/projects/{project}/labels/{label['id']}")
    data = board(admin, base, project)
    assert data["labels"] == [] and data["tasks"][0]["label_ids"] == []


def test_checklist_conta_no_cartao(admin):
    base, project, _, (a,) = setup(admin, "A")
    first = admin.post(f"{base}/tasks/{a}/checklist", json={"text": "um"}).json()
    second = admin.post(f"{base}/tasks/{a}/checklist", json={"text": "dois"}).json()
    admin.patch(f"{base}/tasks/{a}/checklist/{first['id']}", json={"done": True})
    card = board(admin, base, project)["tasks"][0]
    assert (card["check_done"], card["check_total"]) == (1, 2)
    admin.delete(f"{base}/tasks/{a}/checklist/{second['id']}")
    assert [i["text"] for i in admin.get(f"{base}/tasks/{a}/checklists").json()[0]["items"]] == ["um"]


def test_tipo_capa_concluir_e_copiar(admin):
    base, project, columns, (a, b) = setup(admin, "A", "B")
    assert admin.patch(f"{base}/tasks/{a}", json={"kind": "Bug", "cover": "#0c66e4", "done": True}).status_code == 200
    admin.post(f"{base}/tasks/{a}/checklist", json={"text": "um"})
    copy = admin.post(f"{base}/tasks/{a}/copy").json()
    assert (copy["title"], copy["kind"], copy["cover"], copy["done"]) == ("A (cópia)", "Bug", "#0c66e4", False)
    assert order(admin, base, project, columns[0]) == [a, copy["id"], b]
    assert len(admin.get(f"{base}/tasks/{copy['id']}/checklists").json()[0]["items"]) == 1
    admin.patch(f"{base}/tasks/{a}", json={"cover": None})
    assert board(admin, base, project)["tasks"][0]["cover"] is None


def test_arquivar_libera_a_coluna_e_restaura_na_primeira(admin):
    base, project, columns, (a,) = setup(admin, "A")
    admin.patch(f"{base}/tasks/{a}", json={"column_id": columns[1]})
    admin.patch(f"{base}/tasks/{a}", json={"archived": True})
    assert admin.delete(f"{base}/projects/{project}/columns/{columns[1]}").status_code == 204
    restored = admin.patch(f"{base}/tasks/{a}", json={"archived": False}).json()
    assert restored["column_id"] == columns[0] and not restored["archived"]
    history = [h["what"] for h in admin.get(f"{base}/tasks/{a}/history").json()]
    assert "arquivou a tarefa" in history and "restaurou a tarefa" in history


def test_solicitante_e_data_de_criacao(admin):
    base = f"/api/workspaces/{admin.post('/api/workspaces', json={'name': 'Pedidos'}).json()['id']}"
    project = admin.post(f"{base}/projects", json={"name": "Site"}).json()["id"]
    column = admin.get(f"{base}/projects/{project}/board").json()["columns"][0]["id"]
    task = admin.post(f"{base}/projects/{project}/tasks", json={"column_id": column, "title": "A"}).json()
    assert task["requester"] is None and task["created_at"].endswith("Z")
    url = f"{base}/tasks/{task['id']}"
    assert admin.patch(url, json={"requester": "  Cliente Exemplo "}).json()["requester"] == "Cliente Exemplo"
    assert admin.post(f"{url}/copy").json()["requester"] == "Cliente Exemplo"
    assert admin.patch(url, json={"requester": ""}).json()["requester"] is None
    history = [entry["what"] for entry in admin.get(f"{url}/history").json()]
    assert history[-2:] == ["definiu Cliente Exemplo como solicitante", "tirou o solicitante"]


def test_data_de_inicio(admin):
    base = f"/api/workspaces/{admin.post('/api/workspaces', json={'name': 'Linha'}).json()['id']}"
    project = admin.post(f"{base}/projects", json={"name": "Site"}).json()["id"]
    column = admin.get(f"{base}/projects/{project}/board").json()["columns"][0]["id"]
    task = admin.post(f"{base}/projects/{project}/tasks", json={"column_id": column, "title": "A"}).json()["id"]
    url = f"{base}/tasks/{task}"
    assert admin.patch(url, json={"start": "2027-01-05"}).json()["start"] == "2027-01-05"
    assert admin.post(f"{url}/copy").json()["start"] == "2027-01-05"
    assert admin.patch(url, json={"start": None}).json()["start"] is None
    assert admin.get(f"{url}/history").json()[-1]["what"] == "tirou a data de início"


def test_varios_checklists_com_nome(admin):
    base, project, _, (a, b) = setup(admin, "A", "B")
    url = f"{base}/tasks/{a}/checklists"
    first = admin.post(url, json={"name": " Antes "}).json()
    second = admin.post(url, json={"name": "Depois"}).json()
    admin.post(f"{base}/tasks/{a}/checklist", json={"text": "um", "checklist_id": first["id"]})
    admin.post(f"{base}/tasks/{a}/checklist", json={"text": "dois", "checklist_id": second["id"]})
    assert admin.patch(f"{url}/{second['id']}", json={"name": "Entrega"}).status_code == 204
    assert [(c["name"], [i["text"] for i in c["items"]]) for c in admin.get(url).json()] == [("Antes", ["um"]), ("Entrega", ["dois"])]
    # o checklist de um cartao nao aceita item de outro
    assert admin.post(f"{base}/tasks/{b}/checklist", json={"text": "x", "checklist_id": first["id"]}).status_code == 404
    assert admin.delete(f"{url}/{first['id']}").status_code == 204
    assert [c["name"] for c in admin.get(url).json()] == ["Entrega"]
    assert board(admin, base, project)["tasks"][0]["check_total"] == 1


def test_copiar_lista_leva_os_cartoes(admin):
    base, project, columns, (a, b) = setup(admin, "A", "B")
    admin.post(f"{base}/tasks/{a}/checklist", json={"text": "um"})
    admin.patch(f"{base}/tasks/{b}", json={"archived": True})
    url = f"{base}/projects/{project}/columns"
    copy = admin.post(f"{url}/{columns[0]}/copy", json={"name": "Outra"}).json()
    data = board(admin, base, project)
    assert [c["id"] for c in data["columns"]][:2] == [columns[0], copy["id"]]
    cards = [t for t in data["tasks"] if t["column_id"] == copy["id"]]
    assert [(t["title"], t["check_total"]) for t in cards] == [("A", 1)]
    assert admin.post(f"{url}/{columns[0]}/copy", json={"name": "outra"}).status_code == 409
    # copiar a ultima lista nao muda qual e a das concluidas
    admin.post(f"{url}/{columns[-1]}/copy", json={"name": "Mais uma"})
    assert board(admin, base, project)["columns"][-1]["id"] == columns[-1]

