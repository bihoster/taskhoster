"""Na instalacao, o proprio servidor entrega as telas ja compiladas. No desenvolvimento quem faz isso e o Vite."""

import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse

HEADERS = {"X-Content-Type-Options": "nosniff", "X-Frame-Options": "SAMEORIGIN",
           "Referrer-Policy": "strict-origin-when-cross-origin"}


def mount(app: FastAPI, folder: Path | None = None) -> None:
    """Precisa ser chamado depois das rotas da API, porque pega todo endereco que sobrou."""
    folder = folder or Path(os.environ.get("STATIC_DIR", ""))
    if not (folder / "index.html").is_file():
        return
    root = folder.resolve()

    @app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    def page(path: str):
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "Não encontrado")
        file = (root / path).resolve()
        if not (file.is_relative_to(root) and file.is_file()):
            file = root / "index.html"  # endereco desconhecido: a tela mostra o aviso de pagina nao encontrada
        # Arquivo com hash no nome nunca muda; o resto o navegador confere a cada visita
        cache = "public, max-age=31536000, immutable" if file.parent.name == "assets" else "no-cache"
        return FileResponse(file, headers=HEADERS | {"Cache-Control": cache})
