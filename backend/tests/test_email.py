import pytest

from app import mailer
from tests.conftest import ADMIN
from tests.test_projects import make_project

PERSON = {"name": "Carla Exemplo", "email": "carla@example.com", "password": "senha-de-teste-3"}
SERVER = {"host": "smtp.example.com", "from_email": "avisos@example.com", "username": "avisos", "password": "segredo-smtp"}


@pytest.fixture
def sent(monkeypatch, tmp_path):
    """Faz o papel do servidor de e-mail e isola a chave de cifra."""
    box = []
    monkeypatch.setattr(mailer.database, "DATA_DIR", tmp_path)
    monkeypatch.setattr(mailer, "send", lambda server, to, content: box.append((server, to, content)))
    monkeypatch.setattr(mailer, "dispatch", mailer._send_all)
    return box


def test_senha_do_servidor_nunca_volta(admin, sent):
    out = admin.put("/api/email", json=SERVER).json()
    assert out["password_configured"] and "segredo-smtp" not in str(out)
    admin.post("/api/email/test", json={"to": "x@example.com"})
    assert sent[0][0]["password"] == "segredo-smtp"
    assert "segredo-smtp" not in admin.get("/api/audit/search").text
    assert admin.put("/api/email", json={"security": "none"}).status_code == 400


def test_so_administrador(admin, sent):
    carla = admin.post("/api/users", json=PERSON).json()["id"]
    admin.put(f"/api/permissions/user/{carla}", json={"keys": ["sistema.administrar"]})
    admin.post("/api/auth/login", json=PERSON)
    assert admin.get("/api/email").status_code == 403
    assert admin.put("/api/appearance", json={"site_url": "https://outro.example.com"}).status_code == 403
    assert admin.put("/api/appearance", json={"company_name": "Acme", "site_url": ""}).status_code == 200


def test_esqueci_a_senha(admin, sent):
    ask = {"email": ADMIN["email"]}
    assert admin.post("/api/auth/forgot", json=ask).status_code == 403
    admin.put("/api/email", json=SERVER | {"allowed_domains": "outra.com"})
    admin.put("/api/appearance", json={"site_url": "https://tarefas.example.com"})
    assert admin.get("/api/appearance").json()["password_reset"] is True
    assert admin.post("/api/auth/forgot", json={"email": "ninguem@example.com"}).status_code == 204
    assert sent == []
    assert admin.post("/api/auth/forgot", json=ask).status_code == 204
    token = sent[0][2]["text"].split("#redefinir=")[1].split()[0]
    body = {"token": token, "password": "senha-nova-de-teste"}
    assert admin.post("/api/auth/reset", json=body).status_code == 204
    assert admin.post("/api/auth/reset", json=body).status_code == 400
    assert admin.get("/api/auth/me").status_code == 401
    assert admin.post("/api/auth/login", json=ADMIN | {"password": body["password"]}).status_code == 200


def test_texto_do_email(admin, sent):
    admin.put("/api/email", json=SERVER)
    assert admin.put("/api/email/templates/assigned", json={"body": "{senha}"}).status_code == 400
    out = admin.put("/api/email/templates/assigned", json={"subject": "Nova tarefa de {autor}"}).json()
    assert out["customized"]
    preview = admin.post("/api/email/templates/assigned/preview", json={"body": "<b>{tarefa}</b>"}).json()
    assert "<b>" not in preview["html"] and "TH-12" in preview["html"]


def test_avisos_por_email(admin, sent):
    admin.put("/api/email", json=SERVER)
    base, project, columns = make_project(admin)
    carla = admin.post("/api/users", json=PERSON).json()["id"]
    admin.post("/api/workspaces/1/members", json={"user_id": carla})
    task = admin.post(f"{base}/projects/{project}/tasks", json={"title": "A", "column_id": columns[0]}).json()["id"]
    admin.patch(f"{base}/tasks/{task}", json={"assignee_ids": [carla]})
    admin.post(f"{base}/tasks/{task}/comments", json={"body": "@Carla Exemplo pode ver?"})
    assert [to for _, to, _ in sent] == [PERSON["email"]] * 2
    assert "responsável" in sent[0][2]["subject"] and "mencionou" in sent[1][2]["subject"]
    # Fora dos dominios permitidos o aviso nao sai do sistema
    admin.put("/api/email", json={"allowed_domains": "outra.com"})
    admin.post(f"{base}/tasks/{task}/comments", json={"body": "@Carla Exemplo de novo"})
    assert len(sent) == 2
