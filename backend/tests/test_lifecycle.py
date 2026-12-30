"""Ciclo de vida da tarefa: assumir, pausar e liberar. A situacao do projeto sai dos cartoes."""

from sqlalchemy.orm import Session

from app.db import init_db
from app.models import TimeEntry
from tests.test_auth import BRUNO
from tests.test_time import _card, _setup


def _running(engine, task):
    with Session(engine) as db:
        return {e.user_id for e in db.query(TimeEntry).filter_by(task_id=task, ended_at=None, manual=False)}


def _situation(client, base):
    return client.get(f"{base}/projects").json()[0]["situation"]


def test_assumir_leva_para_em_andamento_e_cada_um_pausa_o_seu(admin, engine):
    base, board, columns, new, bruno = _setup(admin)
    task = new("uma")
    me = admin.get("/api/auth/me").json()["id"]
    assert _situation(admin, base) == "planejado"
    assert admin.post(f"{base}/tasks/{task}/assume").status_code == 204
    assert _card(admin, base, board, task)["column_id"] == columns["Em andamento"]
    assert _situation(admin, base) == "andamento"
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.post(f"{base}/tasks/{task}/pause").status_code == 409
    admin.post(f"{base}/tasks/{task}/assume")
    assert _running(engine, task) == {me, bruno}
    assert admin.post(f"{base}/tasks/{task}/pause").status_code == 204
    assert _running(engine, task) == {me}
    assert _card(admin, base, board, task)["paused_ids"] == [bruno]
    assert admin.post(f"{base}/tasks/{task}/resume").status_code == 204
    assert _running(engine, task) == {me, bruno}
    assert admin.post(f"{base}/tasks/{task}/release").status_code == 204
    assert _running(engine, task) == {me}
    found = _card(admin, base, board, task)
    assert found["assignee_ids"] == [me] and found["column_id"] == columns["Em andamento"]


def test_mudar_de_coluna_desfaz_a_pausa_e_concluida_nao_se_assume(admin, engine):
    base, board, columns, new, _ = _setup(admin)
    task = new("uma")
    admin.post(f"{base}/tasks/{task}/assume")
    admin.post(f"{base}/tasks/{task}/pause")
    admin.patch(f"{base}/tasks/{task}", json={"column_id": columns["A fazer"]})
    assert _card(admin, base, board, task)["paused_ids"] == []
    admin.patch(f"{base}/tasks/{task}", json={"done": True})
    assert _situation(admin, base) == "manutencao"
    assert admin.post(f"{base}/tasks/{task}/assume").status_code == 409


def test_subtarefa_assumida_leva_a_principal_sem_tempo(admin, engine):
    base, board, columns, new, bruno = _setup(admin)
    parent = new("principal")
    me = admin.get("/api/auth/me").json()["id"]
    admin.patch(f"{base}/tasks/{parent}", json={"assignee_ids": [bruno]})
    child = admin.post(f"{base}/tasks/{parent}/subtasks", json={"title": "parte"}).json()["id"]
    assert admin.post(f"{base}/tasks/{child}/assume").status_code == 204
    found = _card(admin, base, board, parent)
    assert found["column_id"] == columns["Em andamento"] and found["assignee_ids"] == [bruno]
    assert _running(engine, parent) == set() and _running(engine, child) == {me}


def test_leitor_nao_assume(admin):
    base, board, _, new, _ = _setup(admin)
    task = new("uma")
    admin.put(f"{base}/projects/{board}/access", json={"base_level": 1})
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.post(f"{base}/tasks/{task}/assume").status_code == 403


def test_projeto_encerrado_vai_para_os_arquivados_e_o_pausado_nao_volta_a_contar(admin, engine):
    base, board, _, new, _ = _setup(admin)
    task = new("uma")
    admin.post(f"{base}/tasks/{task}/assume")
    closed = admin.post(f"{base}/projects", json={"name": "Velho"}).json()["id"]
    with engine.begin() as connection:
        connection.exec_driver_sql(f"UPDATE projects SET situation = 'pausado' WHERE id = {board}")
        connection.exec_driver_sql(f"UPDATE projects SET situation = 'encerrado' WHERE id = {closed}")
    init_db(engine)
    assert [p["name"] for p in admin.get(f"{base}/projects").json()] == ["Painel"]
    assert [p["id"] for p in admin.get(f"{base}/projects", params={"archived": True}).json()] == [closed]
    admin.patch(f"{base}/tasks/{task}", json={"priority": "Alta"})
    assert _running(engine, task) == set()
