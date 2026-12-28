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

## Junto do BIHoster

Quem já está logado no BIHoster entra sem segunda senha. Precisa do [portão de serviços](https://github.com/bihoster/bihoster/blob/main/gateway/README.md) ligado.

1. Na pasta do BIHoster, gere a chave deste serviço: `docker compose exec backend python -m app.identity_key taskhoster`
2. Em uma pasta para o taskhoster, baixe o [docker-compose.bihoster.yml](docker-compose.bihoster.yml) e crie um `.env`:

   ```
   BIHOSTER_IDENTITY_KEY=a chave do passo 1
   BIHOSTER_PORTAL_URL=https://bi.exemplo.com
   ```

3. `docker compose -f docker-compose.bihoster.yml up -d`
4. No BIHoster, em Administração > Serviços, cadastre com o identificador `taskhoster` e o endereço interno `http://taskhoster:8000`, e dê a permissão "Acessar serviços".

Os administradores da plataforma no BIHoster são administradores aqui. A conta de cada pessoa é criada na primeira visita; só depois disso ela aparece para ser incluída nas áreas de trabalho. A chave muda se o `GATEWAY_SHARED_SECRET` do BIHoster mudar.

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
