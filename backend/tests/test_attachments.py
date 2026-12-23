import pytest

from app import attachments, db
from tests.test_auth import BRUNO
from tests.test_projects import make_project

HEADER = {"X-Taskhoster": "1"}


@pytest.fixture
def task_path(admin, tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DATA_DIR", tmp_path)
    base, project, columns = make_project(admin)
    task = admin.post(f"{base}/projects/{project}/tasks", json={"title": "A", "column_id": columns[0]}).json()["id"]
    return f"{base}/tasks/{task}"


def test_anexar_baixar_e_registrar(admin, task_path, tmp_path):
    sent = admin.post(f"{task_path}/attachments", files={"file": ("../../nota.html", b"<b>oi</b>")}, headers=HEADER)
    assert sent.status_code == 201 and sent.json()["name"] == "nota.html"
    got = admin.get(f"{task_path}/attachments/{sent.json()['id']}")
    assert got.content == b"<b>oi</b>"
    assert got.headers["content-disposition"].startswith("attachment")
    assert got.headers["content-type"] == "application/octet-stream"
    assert [p.parent.name for p in tmp_path.rglob("*") if p.is_file()] == ["attachments"]
    assert admin.get(f"{task_path}/history").json()[-1]["what"] == 'anexou "nota.html"'


def test_recusa_sem_cabecalho_e_grande_demais(admin, task_path, monkeypatch):
    monkeypatch.setattr(attachments, "MAX_BYTES", 4)
    files = {"file": ("a.txt", b"12345")}
    assert admin.post(f"{task_path}/attachments", files=files).status_code == 400
    assert admin.post(f"{task_path}/attachments", files=files, headers=HEADER).status_code == 413
    assert admin.get(f"{task_path}/attachments").json() == []


def test_quem_nao_participa_nao_baixa(admin, task_path):
    sent = admin.post(f"{task_path}/attachments", files={"file": ("a.txt", b"x")}, headers=HEADER).json()["id"]
    admin.post("/api/users", json=BRUNO)
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.get(f"{task_path}/attachments/{sent}").status_code == 404
    assert admin.get(f"{task_path}/attachments").status_code == 404
