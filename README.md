# task

Projetos e tarefas com registro de quem fez o quê e quando. Roda sozinho ou como serviço do [BIHoster](https://github.com/bihoster/bihoster).

## O que faz

- **Pastas e projetos**, com acesso por área de trabalho, pasta ou projeto.
- **Painel de projetos** em lista ou em quadros, com busca, filtros, favoritos e situação calculada pelos cartões.
- **Assumir, pausar e liberar** no cartão e na subtarefa, com vários responsáveis e um tempo por pessoa.
- **Tarefas** em quadro, lista, calendário ou linha do tempo, com checklist, subtarefas, comentários e anexos.
- **Tempo por tarefa**, contado sozinho dentro do expediente, com correção manual.
- **Permissões, auditoria, relatórios e administração** da marca, do e-mail e do login.

Quem tinha um quadro grande, com um cartão por projeto, pode convertê-lo em pasta e projetos (só o administrador, com prévia antes).

As etapas e decisões estão em [PLANO.md](PLANO.md).

## Instalação

Precisa só do Docker.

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

## Licença

[GNU Affero General Public License v3.0](LICENSE): se você hospedar uma versão modificada para outras pessoas, precisa publicar o código dessa versão.
