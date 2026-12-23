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
