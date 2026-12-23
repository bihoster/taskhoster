from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import proxy, web


def test_telas_compiladas(tmp_path):
    site = tmp_path / "site"
    (site / "assets").mkdir(parents=True)
    (site / "index.html").write_text("<p>tela</p>")
    (site / "assets" / "app-abc.js").write_text("js")
    (tmp_path / "segredo.txt").write_text("fora")
    app = FastAPI()
    web.mount(app, site)
    client = TestClient(app)
    assert "tela" in client.get("/").text and "tela" in client.get("/qualquer/coisa").text
    asset = client.get("/assets/app-abc.js")
    assert asset.text == "js" and "immutable" in asset.headers["cache-control"]
    assert client.get("/api/nada").status_code == 404
    for path in ("/../segredo.txt", "/%2e%2e/segredo.txt", "/..%2fsegredo.txt"):
        assert "fora" not in client.get(path).text


def test_cabecalhos_do_proxy_so_com_permissao(monkeypatch):
    app = FastAPI()
    app.get("/")(lambda: None)
    from starlette.requests import Request

    request = Request({"type": "http", "scheme": "http", "client": ("10.0.0.1", 1), "server": ("x", 80), "path": "/",
                       "query_string": b"", "headers": [(b"x-forwarded-proto", b"https"), (b"x-forwarded-for", b"1.1.1.1, 2.2.2.2")]})
    assert (proxy.scheme(request), proxy.client_ip(request)) == ("http", "10.0.0.1")
    monkeypatch.setattr(proxy, "TRUST_PROXY_HEADERS", True)
    assert (proxy.scheme(request), proxy.client_ip(request)) == ("https", "2.2.2.2")
