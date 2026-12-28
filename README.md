# taskhoster

Quadros de tarefas com registro de quem fez o quê e quando. Roda sozinho ou como serviço do [BIHoster](https://github.com/bihoster/bihoster).

Em construção: já há quadros, tarefas, comentários, permissões, auditoria e administração. As etapas estão em [PLANO.md](PLANO.md).

## Instalação

Precisa só do Docker. Enquanto o repositório for privado, a imagem também é: entre antes no registro com um token do GitHub que tenha `read:packages`.

```bash
docker login ghcr.io -u SEU_USUARIO
```

Baixe o [docker-compose.yml](docker-compose.yml) e, na mesma pasta:

```bash
docker compose up -d
```

Abra `http://localhost:8090` e crie o administrador na primeira tela. **Faça isso logo**: até lá, quem abrir o endereço pode criar essa conta.

Para montar a imagem a partir do código, sem usar a publicada:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
```

| Ajuste (arquivo `.env`) | Para quê | Padrão |
|---|---|---|
| `PORT` | Porta no computador | `8090` |
| `APP_VERSION` | Versão da imagem | `latest` |
| `TRUST_PROXY_HEADERS` | `true` quando há um proxy seu cuidando do HTTPS na frente | `false` |

**Atualizar:** `docker compose pull && docker compose up -d`.

**Backup:** tudo fica no volume de dados (banco, anexos, imagens e a chave que cifra a senha do e-mail):

```bash
docker compose stop
docker compose cp taskhoster:/data ./backup-taskhoster
docker compose start
```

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
