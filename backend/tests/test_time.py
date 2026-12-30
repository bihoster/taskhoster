"""Tempo automatico: conta na coluna em andamento, so no expediente, e dois ao mesmo tempo seguem a regra escolhida."""

from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app import timing
from app.db import init_db
from app.models import TimeEntry, WorkTime
from tests.conftest import ADMIN
from tests.test_auth import BRUNO

RULE = WorkTime(days="0,1,2,3,4", start="08:00", end="18:00", lunch_start="12:00", lunch_end="13:00", overlap="split")
ZONE = ZoneInfo("America/Sao_Paulo")


def test_so_o_expediente_conta():
    # 2026-12-28 e uma segunda; Sao Paulo esta 3 horas atras do UTC
    at = lambda day, hour: datetime(2026, 12, day, hour + 3)
    hours = lambda a, b: timing.work_seconds(a, b, RULE, ZONE) / 3600
    assert hours(at(28, 8), at(28, 18)) == 9
    assert hours(at(28, 11), at(28, 14)) == 2
    assert hours(at(28, 17), at(29, 9)) == 2
    assert hours(datetime(2026, 12, 26, 12), datetime(2026, 12, 27, 20)) == 0


def _setup(admin):
    area = admin.post("/api/workspaces", json={"name": "Uma"}).json()["id"]
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.post(f"/api/workspaces/{area}/members", json={"user_id": bruno})
    base = f"/api/workspaces/{area}"
    board = admin.post(f"{base}/projects", json={"name": "Painel"}).json()["id"]
    columns = {c["name"]: c["id"] for c in admin.get(f"{base}/projects/{board}/board").json()["columns"]}
    new = lambda title: admin.post(f"{base}/projects/{board}/tasks", json={"title": title, "column_id": columns["A fazer"]}).json()["id"]
    return base, board, columns, new, bruno


def _card(client, base, board, task):
    return next(t for t in client.get(f"{base}/projects/{board}/board").json()["tasks"] if t["id"] == task)


def test_assumir_mover_e_parar(admin):
    base, board, columns, new, bruno = _setup(admin)
    task = new("uma")
    admin.put(f"{base}/projects/{board}/access", json={"base_level": None, "users": [{"id": bruno, "level": 3}]})
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.post(f"{base}/tasks/{task}/assume").status_code == 204
    project = admin.get(f"{base}/projects").json()[0]
    assert project["situation"] == "andamento" and [p["id"] for p in project["responsibles"]] == [bruno]
    assert _card(admin, base, board, task)["running"] is False
    admin.patch(f"{base}/tasks/{task}", json={"column_id": columns["Em andamento"]})
    assert _card(admin, base, board, task)["running"] is True
    # Pausar o projeto para o tempo, e retomar volta a contar
    admin.put(f"{base}/projects/{board}/situation", json={"situation": "pausado"})
    assert _card(admin, base, board, task)["running"] is False
    assert admin.post(f"{base}/tasks/{task}/assume").status_code == 409
    admin.put(f"{base}/projects/{board}/situation", json={"situation": "andamento"})
    assert _card(admin, base, board, task)["running"] is True
    admin.patch(f"{base}/tasks/{task}", json={"column_id": columns["Em revisão"]})
    assert _card(admin, base, board, task)["running"] is False


def test_tarefa_dos_outros_so_se_inicia_entrando_nela(admin):
    base, board, columns, new, bruno = _setup(admin)
    task = new("minha")
    admin_id = admin.get("/api/auth/me").json()["id"]
    admin.patch(f"{base}/tasks/{task}", json={"assignee_ids": [admin_id]})
    admin.post("/api/auth/login", json=BRUNO)
    doing = {"column_id": columns["Em andamento"]}
    assert admin.patch(f"{base}/tasks/{task}", json=doing).status_code == 409
    # Tirar outra pessoa e so de quem criou a tarefa e do gestor
    assert admin.patch(f"{base}/tasks/{task}", json={"assignee_ids": [bruno]}).status_code == 403
    assert admin.post(f"{base}/tasks/{task}/assume").status_code == 204
    assert _card(admin, base, board, task)["assignee_ids"] == [admin_id, bruno]
    assert admin.patch(f"{base}/tasks/{task}", json=doing).status_code == 200


def test_cada_responsavel_tem_o_seu_tempo(admin, engine):
    base, board, columns, new, bruno = _setup(admin)
    task = new("dupla")
    admin_id = admin.get("/api/auth/me").json()["id"]
    admin.patch(f"{base}/tasks/{task}", json={"assignee_ids": [admin_id, bruno], "column_id": columns["Em andamento"]})

    def entries():
        with Session(engine) as db:
            return {(e.user_id, e.ended_at is None) for e in db.query(TimeEntry).filter_by(task_id=task)}

    assert entries() == {(admin_id, True), (bruno, True)}
    # Tirar uma pessoa para o tempo so dela
    admin.patch(f"{base}/tasks/{task}", json={"assignee_ids": [admin_id]})
    assert entries() == {(admin_id, True), (bruno, False)}


def test_responsavel_de_antes_vira_o_primeiro_da_lista(admin, engine):
    base, board, _, new, bruno = _setup(admin)
    task = new("antiga")
    with engine.begin() as connection:
        connection.exec_driver_sql("ALTER TABLE tasks ADD COLUMN assignee_id INTEGER REFERENCES users(id)")
        connection.exec_driver_sql(f"UPDATE tasks SET assignee_id = {bruno} WHERE id = {task}")
    init_db(engine)
    assert _card(admin, base, board, task)["assignee_ids"] == [bruno]
    # Quem for tirado depois nao volta na proxima subida
    admin.patch(f"{base}/tasks/{task}", json={"assignee_ids": []})
    init_db(engine)
    assert _card(admin, base, board, task)["assignee_ids"] == []


def test_corrigir_o_tempo_e_configurar_o_expediente(admin):
    base, board, _, new, bruno = _setup(admin)
    task = new("uma")
    admin_id = admin.get("/api/auth/me").json()["id"]
    assert admin.post(f"{base}/tasks/{task}/time", json={"user_id": admin_id, "minutes": 90, "reason": "reuniao"}).status_code == 204
    assert admin.get(f"{base}/tasks/{task}/time").json()["seconds"] == 5400
    assert admin.get(f"{base}/projects").json()[0]["seconds"] == 5400
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.post(f"{base}/tasks/{task}/time", json={"user_id": admin_id, "minutes": -30, "reason": "errado"}).status_code == 403
    new_rule = {"days": [0, 1], "start": "09:00", "end": "17:00", "lunch_start": "12:00", "lunch_end": "12:30", "overlap": "full"}
    assert admin.put("/api/work-time", json=new_rule).status_code == 403
    admin.post("/api/auth/login", json=ADMIN)
    assert admin.put("/api/work-time", json=new_rule).status_code == 204
    assert admin.get("/api/work-time").json() == new_rule


def test_duas_tarefas_ao_mesmo_tempo(engine):
    """Segunda das 8h as 10h numa tarefa; das 9h as 10h outra junto."""
    at = lambda hour: datetime(2026, 12, 28, hour + 3)
    with Session(engine) as db:
        first = TimeEntry(task_id=1, user_id=1, started_at=at(8), ended_at=at(10))
        second = TimeEntry(task_id=2, user_id=1, started_at=at(9), ended_at=at(10))
        db.add_all([first, second])
        db.flush()
        hours = lambda: tuple(timing.seconds_of(db, e, at(10)) / 3600 for e in (first, second))
        rule = WorkTime(id=1)
        db.add(rule)
        for overlap, expected in (("split", (1.5, 0.5)), ("single", (1, 1)), ("full", (2, 1))):
            rule.overlap = overlap
            db.flush()
            assert hours() == expected, overlap


def test_renomear_a_coluna_e_mudar_o_expediente_nao_perdem_o_tempo(admin, engine):
    base, board, columns, new, _ = _setup(admin)
    task = new("uma")
    admin.post(f"{base}/tasks/{task}/assume")
    admin.patch(f"{base}/tasks/{task}", json={"column_id": columns["Em andamento"]})
    admin.patch(f"{base}/projects/{board}/columns/{columns['Em andamento']}", json={"name": "Fazendo"})
    assert _card(admin, base, board, task)["running"] is True
    rule = {"days": [0, 1, 2, 3, 4, 5, 6], "start": "00:00", "end": "23:59", "lunch_start": "12:00", "lunch_end": "12:00",
            "overlap": "full"}
    assert admin.put("/api/work-time", json=rule).status_code == 204
    with Session(engine) as db:
        closed, running = db.query(TimeEntry).order_by(TimeEntry.id).all()
        assert closed.ended_at and closed.seconds is not None
        assert running.ended_at is None and running.started_at == closed.ended_at


def test_quem_sai_da_area_para_de_contar(admin):
    base, board, columns, new, bruno = _setup(admin)
    task = new("uma")
    admin.patch(f"{base}/tasks/{task}", json={"assignee_ids": [bruno], "column_id": columns["Em andamento"]})
    assert _card(admin, base, board, task)["running"] is True
    assert admin.delete(f"{base}/members/{bruno}").status_code < 300
    assert _card(admin, base, board, task)["running"] is False
    admin.post(f"{base}/members", json={"user_id": bruno})
    assert _card(admin, base, board, task)["running"] is True
