# Plano do taskhoster

Cada etapa termina com testes passando e só começa depois de aprovada.


## Primeira versão

| Etapa | Entrega | Pronto quando |
|---|---|---|
| 0 | Base: backend, frontend e testes | Os dois sobem e os testes passam |
| 1 (feita) | Login próprio, primeiro administrador, cadastro de pessoas e áreas de trabalho por equipe. Auditoria desde já | Entrar, sair, criar pessoa e mudar quem participa de uma área ficam registrados |
| 2 (feita) | Projetos (sempre dentro de uma área), quadros, colunas e tarefas que se arrastam, no visual do BIHoster | Criar um quadro e mover uma tarefa |
| 3 (feita) | Anexos (responsável, prazo, prioridade e histórico já vieram na etapa 2) | O histórico mostra cada mudança, com autor e hora |
| 4 (feita) | Comentários, menção com @ e notificações | A pessoa mencionada é avisada |
| 5 (feita) | Tela de auditoria geral, com filtros | Dá para responder quem fez o quê |
| 6 (feita, v0.1.0) | Imagens Docker, CI e instalação sozinho | `docker compose up -d` numa máquina limpa |
| 7 (feita) | Entrar pelo login do BIHoster (portão de serviços) | Sem segunda senha, e cabeçalho forjado é recusado |
| 8 (feita, BIHoster v1.65.0) | Botão Instalar no BIHoster | Com acesso ao Docker, instala; sem ele, mostra o comando |

## Cuidado da etapa 7

O portão informa a pessoa por cabeçalhos (`X-BH-User-Email`). Os serviços dividem uma rede do Docker, então outro serviço
poderia chamar o taskhoster direto, com o cabeçalho forjado. Antes de confiar no cabeçalho, o desenho precisa provar que o
pedido veio do portão (rede própria por serviço ou identidade assinada). Isso muda também o BIHoster.

## Depois da primeira versão

Chat, sprints, relatórios, automações e integrações.

## Em aberto

- Licença: AGPL v3, a mesma do BIHoster (2026-12-28).
- Endereço, repositório, imagem e banco continuam com o nome taskhoster; só o nome na tela virou task.

## Feito fora das etapas
- Frontend no mesmo padrao do BIHoster (barra do topo, menu, icones, janelas, tema escuro, Minha conta e busca de tarefas). Os estilos copiados ficam em `frontend/src/bihoster.css`; o que e so do taskhoster fica em `index.css`.
- Logo em `frontend/public/icon.svg` (aprovada em 2026-12-28): quatro capsulas em volta de um ponto. Nome na tela: task.
- Auditoria igual a do BIHoster: abas Registros e Analiticos (painel editavel, componentes copiados em `frontend/src/components/audit`). O botao Reverter entrou junto com as permissoes.
- Permissoes por pessoa e por grupo, no sistema ou por area (`backend/app/access.py`), e reversao de acoes pela auditoria. Participar da area libera ver; a permissao libera fazer.
- Botao "Novo" no quadro (tarefa, projeto, coluna, raia). Raia e uma faixa horizontal por projeto.
- Renomear e excluir colunas (so vazias) e raias, pelo menu de tres pontos.
- Quadro no estilo Trello/Jira, com a identidade do BIHoster. Parte 1: visual dos cartoes, ordem e arraste de cartoes e colunas. Parte 2: etiquetas, checklist, tipo, concluir, copiar e arquivar. Parte 3: filtros, visoes em lista, calendario e timeline (com data de inicio), avisos de prazo no sino e edicao rapida no cartao. Parte 4: subtarefas, dependencias, descricao formatada e edicao de comentario. Parte 5: renomear e arquivar projeto e a tela Minhas tarefas. Parte 6: acoes em varias tarefas na lista. Parte 7: tarefas que se repetem (a proxima nasce ao concluir). Parte 8: relatorios de entregas, atrasos e carga por pessoa, com a permissao de ver a equipe; filtros por periodo, area, projeto e pessoas, com a lista das tarefas, filtros salvos com nome e exportacao para Excel. Visao Lista com situacao em cores, avatar, prazo e prioridade, editaveis na propria linha. Calendario com arraste para mudar o prazo e bandeja de tarefas sem prazo. Parte 9: automacoes por coluna (trocar responsavel, prioridade e prazo quando a tarefa entra). Parte 10: sprints, etapa 1 (criar e ativar sprint, pontos, tarefas no sprint e resumo no quadro). Etapa 2: encerrar o sprint, guardando os numeros e movendo o que sobrou. Etapa 3: planejado, entregue e burndown dos sprints nos Relatorios e no Excel.
- Administracao: nome, cores, logo e favicon (`backend/app/appearance.py`).
- Administracao > Geral igual a do BIHoster: URL do site, e-mail de suporte, fuso horario e HTTPS.
- Administracao > Marca igual a do BIHoster: tela de login (centralizada ou dividida) e textos das telas de aviso.
- Administracao > Autenticacao: criacao de conta (desligada por padrao) e login com Google. So o administrador mexe.
- Administracao > E-mail: servidor SMTP, teste, logo e textos; avisos de tarefa por e-mail e "Esqueci minha senha". So o administrador mexe.
- Seletor de areas no menu lateral, com "Criar area de trabalho" para quem tem a permissao.
- Areas de trabalho como no Trello e no Notion: criar com descricao, cor e pessoas; configuracoes com icones prontos ou imagem, participantes e arquivar/restaurar.
