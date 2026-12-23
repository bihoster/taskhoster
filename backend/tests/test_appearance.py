from tests.conftest import ADMIN
from tests.test_auth import BRUNO

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 20
HEADER = {"X-Taskhoster": "1"}


def test_marca(admin):
    assert admin.get("/api/appearance").json()["company_name"] == "taskhoster"
    assert admin.put("/api/appearance", json={"primary_color": "red"}).status_code == 422
    assert admin.put("/api/appearance", json={"company_name": " Acme ", "primary_color": "#065F46"}).status_code == 200
    bad = {"file": ("x.png", b"<svg onload=alert(1)>", "image/png")}
    assert admin.post("/api/appearance/logo", files=bad, headers=HEADER).status_code == 400
    good = {"file": ("x.png", PNG, "image/png")}
    assert admin.post("/api/appearance/logo", files=good).status_code == 400
    url = admin.post("/api/appearance/logo", files=good, headers=HEADER).json()["logo_url"]
    admin.post("/api/users", json=BRUNO)

    admin.cookies.clear()
    assert admin.get("/api/appearance").json()["company_name"] == "Acme"
    assert admin.get(url).content == PNG
    assert admin.get("/api/appearance/files/outro.png").status_code == 404
    assert admin.put("/api/appearance", json={"company_name": "X"}).status_code == 401
    admin.post("/api/auth/login", json=BRUNO)
    assert admin.put("/api/appearance", json={"company_name": "X"}).status_code == 403
    assert admin.delete("/api/appearance/logo").status_code == 403

    admin.post("/api/auth/login", json=ADMIN)
    assert admin.delete("/api/appearance/logo").json()["logo_url"] is None
    assert admin.get(url).status_code == 404
    assert any(r["action"] == "configuracao_alterada" for r in admin.get("/api/audit/search").json()["items"])


def test_dados_gerais(admin):
    for bad in ({"site_url": "acme.com"}, {"support_email": "nada"}, {"timezone": "Marte/Olympus"}):
        assert admin.put("/api/appearance", json=bad).status_code == 422
    good = {"site_url": "https://tarefas.acme.com", "support_email": "suporte@acme.com", "timezone": "America/Manaus"}
    assert admin.put("/api/appearance", json=good).json()["timezone"] == "America/Manaus"
    assert admin.get("/api/audit/summary").json()["timezone"] == "America/Manaus"
    assert admin.put("/api/appearance", json={"support_email": ""}).json()["support_email"] is None


def test_forcar_https(admin):
    assert admin.get("/api/appearance", follow_redirects=False).status_code == 200
    admin.put("/api/appearance", json={"force_https": True})
    response = admin.get("/api/appearance", follow_redirects=False)
    assert response.status_code == 301 and response.headers["location"].startswith("https://")
    assert admin.get("http://localhost/api/appearance", follow_redirects=False).status_code == 200
    assert admin.get("/api/health", follow_redirects=False).status_code == 200


def test_tela_de_login_e_textos(admin):
    assert admin.put("/api/appearance", json={"login_layout": "outro"}).status_code == 422
    assert admin.put("/api/appearance", json={"texts": {"qualquer": "x"}}).status_code == 422
    assert admin.put("/api/appearance", json={"texts": {"error_button": "x" * 41}}).status_code == 422
    admin.put("/api/appearance", json={"login_layout": "split", "texts": {"error_title": "Ops", "no_access_title": "Oi"}})
    data = admin.put("/api/appearance", json={"texts": {"error_title": " "}}).json()
    assert data["login_layout"] == "split" and data["texts"] == {"no_access_title": "Oi"}
    image = {"file": ("x.png", PNG, "image/png")}
    url = admin.post("/api/appearance/login-image", files=image, headers=HEADER).json()["login_image_url"]
    assert admin.get(url).content == PNG
    assert admin.delete("/api/appearance/login-image").json()["login_image_url"] is None
