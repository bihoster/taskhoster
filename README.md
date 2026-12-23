# taskhoster

Quadros de tarefas com registro de quem fez o quê e quando. Roda sozinho ou como serviço do [BIHoster](https://github.com/bihoster/bihoster).

Em construção: já há login, pessoas e áreas de trabalho; projetos e tarefas com histórico, dentro de cada área. As etapas estão em [PLANO.md](PLANO.md).

## Desenvolvimento

```bash
cd backend
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt
.venv/Scripts/python -m uvicorn app.main:app --reload --port 8010
```

```bash
cd frontend
npm install
npm run dev
```

No Linux e no macOS, troque `.venv/Scripts/python` por `.venv/bin/python`.
